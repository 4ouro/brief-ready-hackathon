import "server-only";
import Anthropic, { APIError } from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { AiAnswerSchema, AiCheckSchema, AiWordingSchema, MAX_QUOTE_LENGTH, type Extraction } from "@/lib/contract";
import { judgeAnswer, type Question } from "@/lib/rules/review";
import { addsDetail, checkPoint } from "@/lib/rules/verify";
import { log } from "./log";
import { CHECK_INSTRUCTIONS, INSTRUCTIONS, REWORD_INSTRUCTIONS } from "./prompt";

const HAIKU = { id: "claude-haiku-5-5", effort: "low", timeoutMs: 12_000, retries: 0 } as const;
const SONNET = { id: "claude-sonnet-5-6", effort: "medium", timeoutMs: 35_000, retries: 1 } as const;
/** The second look. Always Sonnet, so Haiku never judges its own work. */
const CHECKER = { id: "claude-sonnet-5-6", effort: "low", timeoutMs: 12_000, retries: 1 } as const;
type Model = typeof HAIKU | typeof SONNET | typeof CHECKER;

/** Longer messages go straight to Sonnet. */
const HAIKU_MAX_CHARS = 2_500;
const MAX_OUTPUT_TOKENS = 12_000;
/** Reading must end by now, so that enough of the route's 50 seconds is left for the second look. */
const READ_MS = 36_000;

const EXTRACT = { step: "extract", system: INSTRUCTIONS, schema: AiAnswerSchema, format: zodOutputFormat(AiAnswerSchema) };
const CHECK = { step: "check", system: CHECK_INSTRUCTIONS, schema: AiCheckSchema, format: zodOutputFormat(AiCheckSchema) };
const REWORD = { step: "reword", system: REWORD_INSTRUCTIONS, schema: AiWordingSchema, format: zodOutputFormat(AiWordingSchema) };
type Task<T> = { step: string; system: string; schema: z.ZodType<T>; format: ReturnType<typeof zodOutputFormat> };

let client: Anthropic | undefined;

/** One very long quote must not cost the whole answer. Its beginning is still the client's own words, and the rules judge only that. */
function shortenQuotes(json: unknown): unknown {
  if (!json || typeof json !== "object" || !("points" in json) || !Array.isArray(json.points)) return json;
  const points = json.points.map((point: { quote?: unknown } | null) =>
    typeof point?.quote === "string" && point.quote.length > MAX_QUOTE_LENGTH
      ? { ...point, quote: point.quote.slice(0, MAX_QUOTE_LENGTH).replace(/\s+\S*$/, "") }
      : point);
  return { ...json, points };
}

async function ask<T>(client: Anthropic, task: Task<T>, model: Model, content: string, requestId: string, signal: AbortSignal): Promise<T> {
  const startedAt = Date.now();
  // create() and not parse(): the error text of parse() can contain the client's words.
  const response = await client.messages.create(
    {
      model: model.id,
      max_tokens: MAX_OUTPUT_TOKENS,
      system: [{ type: "text", text: task.system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content }],
      output_config: { effort: model.effort, format: { type: task.format.type, schema: task.format.schema } },
    },
    { timeout: model.timeoutMs, maxRetries: model.retries, signal },
  );
  log("info", "ai_answer", {
    requestId,
    step: task.step,
    model: model.id,
    ms: Date.now() - startedAt,
    stopReason: response.stop_reason ?? undefined,
    inputTokens: response.usage.input_tokens,
    outputTokens: response.usage.output_tokens,
    cacheRead: response.usage.cache_read_input_tokens ?? 0,
    cacheWrite: response.usage.cache_creation_input_tokens ?? 0,
  });
  if (response.stop_reason !== "end_turn") throw new Error(`The AI stopped early: ${response.stop_reason}`);

  const text = response.content.map((block) => (block.type === "text" ? block.text : "")).join("");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    // The original error quotes the text, so it is left out on purpose.
    throw new Error(`The AI's answer is not valid JSON (${text.length} characters)`);
  }
  const result = task.schema.safeParse(shortenQuotes(json));
  if (!result.success) {
    throw new Error(`The AI's answer has the wrong shape: ${result.error.issues.slice(0, 5).map((issue) => `${issue.path.join(".")} ${issue.code}`).join(", ")}`);
  }
  return result.data;
}

/** What went wrong, without anything the client wrote. */
function describe(error: unknown) {
  const { name, message, cause } = error instanceof Error ? error : new Error(String(error));
  return {
    error: name,
    detail: message.slice(0, 300),
    cause: cause instanceof Error ? `${cause.name}: ${cause.message}`.slice(0, 300) : undefined,
    status: error instanceof APIError ? error.status : undefined,
    anthropicRequestId: error instanceof APIError ? (error.requestID ?? undefined) : undefined,
  };
}

/** A real point is a few words, or a list of up to 180 characters (prompt.ts). Longer text is the AI doing other work for a visitor. */
const MAX_POINT_CHARS = 200;
/** Fewer words in a row than this can match our instructions by chance. */
const COPIED_WORDS = 8;
const plain = (text: string) => ` ${text.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(" ") ?? ""} `;
const OUR_TEXT = plain(`${INSTRUCTIONS} ${CHECK_INSTRUCTIONS} ${REWORD_INSTRUCTIONS}`);

function copiesOurText(text: string, message: string): boolean {
  const words = plain(text).trim().split(" ");
  const said = plain(message);
  return words.some((_, start) => {
    const run = ` ${words.slice(start, start + COPIED_WORDS).join(" ")} `;
    return start + COPIED_WORDS <= words.length && OUR_TEXT.includes(run) && !said.includes(run);
  });
}

/**
 * Empties every point that must not leave the server: not in the message, too long, or copied from our instructions.
 * The page hides points without a quote, but anyone can read the raw answer. The empty point stays, so the page can count it.
 */
export function emptyBadPoints(message: string, extraction: Extraction, requestId: string): Extraction {
  let emptied = 0;
  const points = extraction.points.map((point) => {
    const bad = checkPoint(message, point).status === "dropped" || point.text.length > MAX_POINT_CHARS || copiesOurText(point.text, message);
    if (!bad) return point;
    emptied++;
    return { ...point, text: "left out", quote: "" };
  });
  if (emptied > 0) log("warn", "ai_points_emptied", { requestId, emptied });
  return { ...extraction, points };
}

/**
 * Lets a second AI look for mistakes in the points that passed the rules. It can only keep points out of Confirmed.
 * When it fails or skips a point, that point has no `check` and shows as Unclear.
 */
export async function checkPoints(message: string, extraction: Extraction, apiKey: string, requestId: string, signal: AbortSignal): Promise<Extraction> {
  const { toCheck } = judgeAnswer(message, extraction);
  if (toCheck.length === 0) return extraction;
  client ??= new Anthropic({ apiKey });
  const notes = toCheck.map((index) => {
    const { topic, stance, text, quote } = extraction.points[index]!;
    return { point: index, heading: topic, claim: stance === "excluded" ? `Not included: ${text}` : text, words: quote };
  });
  try {
    const { verdicts } = await ask(client, CHECK, CHECKER, JSON.stringify({ message, notes }), requestId, signal);
    const points = extraction.points.map((point, index) => {
      const own = toCheck.includes(index) ? verdicts.filter((verdict) => verdict.point === index) : [];
      // Two different verdicts for one point are no verdict.
      return own.length > 0 && own.every(({ verdict }) => verdict === own[0]!.verdict) ? { ...point, check: own[0]!.verdict } : point;
    });
    const count = (wanted: boolean) => points.filter(({ check }) => check && (check === "agreed") === wanted).length;
    log("info", "ai_double_checked", { requestId, asked: toCheck.length, agreed: count(true), rejected: count(false) });
    return { ...extraction, points };
  } catch (error) {
    log("error", "ai_check_failed", { requestId, asked: toCheck.length, ...describe(error) });
    return extraction;
  }
}

/**
 * Asks the AI for the client's points, then has them checked. Sonnet is asked when the message is long, when Haiku fails,
 * or when Haiku's answer breaks a rule. Throws only when no model gave a readable answer.
 */
export async function extractPoints(message: string, apiKey: string, requestId: string, signal: AbortSignal): Promise<Extraction> {
  client ??= new Anthropic({ apiKey });
  const readSignal = AbortSignal.any([signal, AbortSignal.timeout(READ_MS)]);
  const models: Model[] = message.length > HAIKU_MAX_CHARS ? [SONNET] : [HAIKU, SONNET];
  let usable: Extraction | null = null;
  let lastError: unknown;

  for (const model of models) {
    try {
      const extraction = await ask(client, EXTRACT, model, message, requestId, readSignal);
      const { weak } = judgeAnswer(message, extraction);
      log("info", "ai_checked", { requestId, model: model.id, points: extraction.points.length, weak });
      usable = extraction;
      if (!weak) break;
    } catch (error) {
      lastError = error;
      log("error", "ai_failed", { requestId, model: model.id, ...describe(error) });
      if (readSignal.aborted) break;
    }
  }
  if (usable) return checkPoints(message, emptyBadPoints(message, usable, requestId), apiKey, requestId, signal);
  throw new Error("No AI model gave a usable answer", { cause: lastError });
}

/**
 * Asks Haiku to fit the wording of the questions to the project. Which questions are asked never changes.
 * Code throws away a wording that adds a fact, copies our instructions, is not a question or grew too long, so that question keeps its own words.
 */
export async function rewordQuestions(message: string, questions: Pick<Question, "id" | "text">[], apiKey: string, requestId: string, signal: AbortSignal) {
  client ??= new Anthropic({ apiKey });
  try {
    const answer = await ask(client, REWORD, HAIKU, JSON.stringify({ message, questions }), requestId, signal);
    const reworded = questions.flatMap(({ id, text: original }) => {
      const text = answer.questions.find((question) => question.id === id)?.text.replace(/\s+/g, " ");
      const good = text && text !== original && text.endsWith("?") && text.length <= 300 && !addsDetail(text, `${message}\n${original}`) && !copiesOurText(text, `${message}\n${original}`);
      return good ? [{ id, text }] : [];
    });
    log("info", "questions_reworded", { requestId, asked: questions.length, kept: reworded.length });
    return reworded;
  } catch (error) {
    log("error", "ai_reword_failed", { requestId, ...describe(error) });
    throw new Error("The questions could not be reworded", { cause: error });
  }
}
