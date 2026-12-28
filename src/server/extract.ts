import "server-only";
import Anthropic, { APIError } from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { ExtractionSchema, type Extraction } from "@/lib/contract";
import { needsStrongerModel } from "@/lib/rules/review";
import { log } from "./log";
import { INSTRUCTIONS } from "./prompt";

const HAIKU = { id: "claude-haiku-5-5", effort: "low", timeoutMs: 12_000, retries: 0 } as const;
const SONNET = { id: "claude-sonnet-5-6", effort: "medium", timeoutMs: 30_000, retries: 1 } as const;
type Model = typeof HAIKU | typeof SONNET;

/** Longer messages go straight to Sonnet. */
const HAIKU_MAX_CHARS = 2_500;
const MAX_OUTPUT_TOKENS = 12_000;

const OUTPUT_FORMAT = zodOutputFormat(ExtractionSchema);

let client: Anthropic | undefined;

async function ask(client: Anthropic, model: Model, message: string, requestId: string, signal: AbortSignal): Promise<Extraction> {
  const startedAt = Date.now();
  // create() and not parse(): the error text of parse() can contain the client's words.
  const response = await client.messages.create(
    {
      model: model.id,
      max_tokens: MAX_OUTPUT_TOKENS,
      system: [{ type: "text", text: INSTRUCTIONS, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: message }],
      output_config: { effort: model.effort, format: { type: OUTPUT_FORMAT.type, schema: OUTPUT_FORMAT.schema } },
    },
    { timeout: model.timeoutMs, maxRetries: model.retries, signal },
  );
  log("info", "ai_answer", {
    requestId,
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
  const result = ExtractionSchema.safeParse(json);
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

/**
 * Asks the AI for the client's points. Sonnet is asked when the message is long, when Haiku fails,
 * or when Haiku's answer breaks a rule. Throws only when no model gave a readable answer.
 */
export async function extractPoints(message: string, apiKey: string, requestId: string, signal: AbortSignal): Promise<Extraction> {
  client ??= new Anthropic({ apiKey });
  const models: Model[] = message.length > HAIKU_MAX_CHARS ? [SONNET] : [HAIKU, SONNET];
  let usable: Extraction | null = null;
  let lastError: unknown;

  for (const model of models) {
    try {
      const extraction = await ask(client, model, message, requestId, signal);
      const weak = needsStrongerModel(message, extraction);
      log("info", "ai_checked", { requestId, model: model.id, points: extraction.points.length, weak });
      usable = extraction;
      if (!weak) break;
    } catch (error) {
      lastError = error;
      log("error", "ai_failed", { requestId, model: model.id, ...describe(error) });
      if (signal.aborted) break;
    }
  }
  if (usable) return usable;
  throw new Error("No AI model gave a usable answer", { cause: lastError });
}
