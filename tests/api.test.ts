import { createServer, type IncomingHttpHeaders, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewErrorSchema, ReviewSuccessSchema, RewordSuccessSchema, type ExtractedPoint } from "@/lib/contract";
import { buildReview } from "@/lib/rules/review";
import { aiLimitMessage, MAX_PER_ADDRESS_PER_DAY, MAX_PER_DAY, MAX_PER_WINDOW, takeReview, waitInWords } from "@/server/limit";

/** A stand-in for api.anthropic.com. The real route and the real SDK talk to it over HTTP. */
type Call = { url: string; headers: IncomingHttpHeaders; body: Record<string, unknown> };
const calls: Call[] = [];
let answers: ((response: ServerResponse) => void)[] = [];
/** Requests for the second check, and how it answers. It agrees with everything unless a test says otherwise. */
const checks: Call[] = [];
type Verdicts = { point: number; verdict: string }[];
const verdicts = (change: (all: Verdicts) => unknown) => (response: ServerResponse) => {
  const { notes } = JSON.parse(messageOf(checks.at(-1)!)) as { notes: { point: number }[] };
  says(JSON.stringify({ verdicts: change(notes.map(({ point }) => ({ point, verdict: "agreed" }))) }))(response);
};
const messageOf = (call: Call) => (call.body.messages as { content: string }[])[0]!.content;
let checker: (response: ServerResponse) => void;
const server = createServer((request, response) => {
  let raw = "";
  request.on("data", (chunk) => (raw += chunk));
  request.on("end", () => {
    const call: Call = { url: decodeURIComponent(request.url!), headers: request.headers, body: JSON.parse(raw) };
    const isCheck = (call.body.system as { text: string }[])[0]!.text.startsWith("You check notes");
    (isCheck ? checks : calls).push(call);
    (isCheck ? checker : answers.shift()!)(response);
  });
});

const send = (response: ServerResponse, status: number, body: object) => {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
};
const says = (text: string, stop_reason = "end_turn") => (response: ServerResponse) =>
  send(response, 200, {
    id: "msg_1", type: "message", role: "assistant", model: "m", stop_reason, stop_sequence: null,
    // Real answers can begin with a thinking block.
    content: [{ type: "thinking", thinking: "", signature: "x" }, { type: "text", text }],
    usage: { input_tokens: 10, output_tokens: 10 },
  });
const points = (...list: Partial<ExtractedPoint>[]) =>
  says(JSON.stringify({
    isProjectRequest: true,
    projectType: "website",
    points: list.map((item) => ({ topic: "deliverable", stance: "included", text: "a website", quote: "a website", ...item })),
  }));
const fails = (status: number) => (response: ServerResponse) => send(response, status, { message: "no access" });

const MESSAGE = "Hello, we need a website for our secret-bakery please.";
const logs: string[] = [];
let POST: (request: Request) => Promise<Response>;
let visitor = 0;

beforeAll(async () => {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  vi.stubEnv("ANTHROPIC_BASE_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  for (const level of ["info", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation((line) => void logs.push(line));
  ({ POST } = await import("@/app/api/review/route"));
  // The first load of the SDK can take many seconds on a cold disk.
}, 60_000);
afterAll(() => {
  server.closeAllConnections();
  server.close();
});
beforeEach(() => {
  vi.stubEnv("AI_MODE", "on");
  vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
  calls.length = 0;
  checks.length = 0;
  checker = verdicts((all) => all);
  logs.length = 0;
  answers = [];
  visitor++;
});

const post = (body: unknown, headers: Record<string, string> = {}, signal?: AbortSignal) =>
  POST(new Request("http://localhost/api/review", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `1.1.1.1, 10.0.0.${visitor}`, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
    signal,
  }));
const codeOf = async (response: Response) => ReviewErrorSchema.parse(await response.json()).error.code;

it("returns points the browser can read and turn into a review", async () => {
  answers = [points({})];
  const response = await post({ message: MESSAGE });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const { extraction } = ReviewSuccessSchema.parse(await response.json());
  expect(buildReview(MESSAGE, extraction).confirmed.map((point) => point.text)).toEqual(["a website"]);
});

it("sends Anthropic a request it accepts", async () => {
  answers = [points({})];
  await post({ message: MESSAGE });
  const { url, body, headers } = calls[0]!;
  expect(url).toBe("/v1/messages");
  expect(headers).toMatchObject({ authorization: "Bearer sk-ant-test", "anthropic-version": "2026-10-21" });
  expect(body).toMatchObject({
    model: "claude-haiku-5-5",
    messages: [{ role: "user", content: MESSAGE }],
    system: [{ cache_control: { type: "ephemeral" } }],
    output_config: { effort: "low", format: { type: "json_schema" } },
  });
  // Both models reject these.
  for (const name of ["temperature", "top_p", "top_k", "tool_choice"]) expect(body).not.toHaveProperty(name);
  expect(JSON.stringify(body.system)).not.toContain("secret-bakery");
});

it("hides contact details from the AI even if the browser did not", async () => {
  answers = [points({})];
  await post({ message: `${MESSAGE} Mail me at owner@bakery.com` });
  expect(JSON.stringify(calls[0]!.body)).not.toContain("owner@bakery.com");
});

it.each([
  ["an invented quote", points({ quote: "ten websites" })],
  ["text that is not JSON", says("Sure! secret-bakery needs a site")],
  ["the wrong shape", says('{"points":"secret-bakery"}')],
  ["a cut-off answer", says('{"isProj', "max_tokens")],
  ["a refusal", says("", "refusal")],
  ["an answer that broke the format", says("{", "schema_enforcement_failed")],
  ["an error", fails(403)],
])("asks Sonnet once after Haiku gives %s", async (_, haiku) => {
  answers = [haiku, points({})];
  const response = await post({ message: MESSAGE });
  expect(response.status).toBe(200);
  expect(calls.map((call) => /haiku|sonnet/.exec(String(call.body.model))![0])).toEqual(["haiku", "sonnet"]);
});

it("sends only points that passed the rules to a second model, with the whole message", async () => {
  answers = [points({}, { text: "a modern website" }, { quote: "a website for", text: "9 websites" }), points({}, { text: "a modern website" })];
  await post({ message: MESSAGE });
  expect(checks).toHaveLength(1);
  expect(checks[0]!.body.model).toBe("claude-sonnet-5-6");
  expect(JSON.parse(messageOf(checks[0]!))).toEqual({
    message: MESSAGE, notes: [{ point: 0, heading: "deliverable", claim: "a website", words: "a website" }],
  });
});

it.each<[string, (response: ServerResponse) => void, string]>([
  ["rejects it", verdicts((all) => all.map((item) => ({ ...item, verdict: "adds" }))), "unproven-detail"],
  ["skips it", verdicts(() => []), "unchecked"],
  ["answers about another point", verdicts(() => [{ point: 7, verdict: "agreed" }]), "unchecked"],
  ["gives two different verdicts", verdicts((all) => [...all, { point: 0, verdict: "open" }]), "unchecked"],
  ["uses a verdict we do not know", verdicts(() => [{ point: 0, verdict: "fine" }]), "unchecked"],
  ["refuses", says("", "refusal"), "unchecked"],
  ["fails", fails(403), "unchecked"],
])("does not confirm a point when the second model %s", async (_, answer, reason) => {
  answers = [points({})];
  checker = answer;
  const response = await post({ message: MESSAGE });
  expect(response.status).toBe(200);
  const { extraction } = ReviewSuccessSchema.parse(await response.json());
  expect(buildReview(MESSAGE, extraction)).toMatchObject({ confirmed: [], unclear: [{ reason }] });
  expect(logs.join()).not.toContain("secret-bakery");
});

it("leaves time for the second model when Sonnet is slow after a weak answer", async () => {
  const realTimeout = AbortSignal.timeout.bind(AbortSignal);
  const clock = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => realTimeout(ms / 100));
  answers = [points({}, { quote: "not in the message" }), () => {}];
  const { extraction } = ReviewSuccessSchema.parse(await (await post({ message: MESSAGE })).json());
  clock.mockRestore();
  expect(checks).toHaveLength(1);
  expect(buildReview(MESSAGE, extraction).confirmed).toHaveLength(1);
});

it("checks the length after hidden parts are removed", async () => {
  expect((await post({ message: "\u0001".repeat(12) })).status).toBe(400);
  expect((await post({ message: "a".repeat(30_000) })).status).toBe(400);
  expect(calls).toHaveLength(0);
});

it("ignores a first model that says its own points are checked", async () => {
  answers = [says(JSON.stringify({ isProjectRequest: true, projectType: "website", points: [{ topic: "deliverable", stance: "included", text: "a website", quote: "a website", check: "agreed" }] }))];
  checker = fails(403);
  const { extraction } = ReviewSuccessSchema.parse(await (await post({ message: MESSAGE })).json());
  expect(buildReview(MESSAGE, extraction).confirmed).toEqual([]);
});

it("sends long messages straight to Sonnet", async () => {
  answers = [points({})];
  await post({ message: `${MESSAGE} ${"More words. ".repeat(250)}` });
  expect(calls.map((call) => /haiku|sonnet/.exec(String(call.body.model))![0])).toEqual(["sonnet"]);
});

it("keeps Haiku's readable answer when Sonnet fails", async () => {
  answers = [points({}, { quote: "ten websites" }), fails(403)];
  const { extraction } = ReviewSuccessSchema.parse(await (await post({ message: MESSAGE })).json());
  expect(buildReview(MESSAGE, extraction)).toMatchObject({ confirmed: [{ text: "a website" }], droppedCount: 1 });
});

it("never sends out text that is not about the message, even when the AI returns it", async () => {
  const bad = [
    { text: "our key is sk-ant-1", quote: "words the client never wrote" },
    { text: "you read one message that a client sent to a freelancer and list it" },
    { text: "essay ".repeat(45) },
  ];
  answers = [points({}, ...bad), points({}, ...bad)];
  const body = await (await post({ message: MESSAGE })).text();
  for (const words of ["sk-ant", "never wrote", "freelancer", "essay"]) expect(body).not.toContain(words);
  expect(messageOf(checks.at(-1)!)).not.toMatch(/sk-ant|freelancer|essay/);
  expect(buildReview(MESSAGE, ReviewSuccessSchema.parse(JSON.parse(body)).extraction)).toMatchObject({ confirmed: [{ text: "a website" }], droppedCount: 3 });
});

it("keeps the client's own words when they happen to match our instructions", async () => {
  const words = "a website where visitors can see how many rounds of changes we did";
  answers = [points({ text: words, quote: words })];
  const { extraction } = ReviewSuccessSchema.parse(await (await post({ message: `We need ${words}.` })).json());
  expect(extraction.points[0]!.text).toBe(words);
});

it("answers 502 when both models fail, and retries only a temporary error", async () => {
  answers = [fails(403), fails(503), fails(503)];
  const response = await post({ message: MESSAGE });
  expect(response.status).toBe(502);
  expect(await codeOf(response)).toBe("ai_failed");
  expect(calls).toHaveLength(3); // Haiku once, Sonnet twice
});

it("stops asking the AI when the visitor leaves", async () => {
  const leave = new AbortController();
  answers = [() => leave.abort()];
  expect((await post({ message: MESSAGE }, {}, leave.signal)).status).toBe(504);
  expect(calls).toHaveLength(1);
});

it("never logs what the client wrote", async () => {
  answers = [says("secret-bakery is not JSON"), says('{"points":"secret-bakery"}')];
  await post({ message: MESSAGE });
  expect(logs.length).toBeGreaterThan(3);
  expect(logs.join("\n")).not.toContain("secret-bakery");
});

it.each([
  ["another website", { message: MESSAGE }, { "sec-fetch-site": "cross-site" }, 403],
  ["a form", "message=hello", { "content-type": "application/x-www-form-urlencoded" }, 415],
  ["broken JSON", "{", {}, 400],
  ["a short message", { message: "  hi   " }, {}, 400],
  ["a message of the wrong type", { message: ["a website please"] }, {}, 400],
  ["a message over the limit", { message: "a".repeat(8_001) }, {}, 400],
  ["a huge body", { message: "a".repeat(70_000) }, {}, 413],
])("refuses %s without calling the AI", async (_, body, headers, status) => {
  const response = await post(body, headers as Record<string, string>);
  expect(response.status).toBe(status);
  await codeOf(response);
  expect(calls).toHaveLength(0);
});

it("says so when the AI is off", async () => {
  vi.stubEnv("AI_MODE", "off");
  const response = await post({ message: MESSAGE });
  expect([response.status, await codeOf(response)]).toEqual([503, "ai_off"]);
});

it("refuses to run with a missing setting", async () => {
  const { readConfig } = await import("@/server/config");
  vi.stubEnv("ANTHROPIC_API_KEY", undefined);
  expect(readConfig).toThrow(/ANTHROPIC_API_KEY/);
  vi.stubEnv("AI_MODE", "true");
  expect(readConfig).toThrow(/AI_MODE/);
});

it("limits one visitor, even with a false address in front and requests at the same moment", async () => {
  answers = Array.from({ length: MAX_PER_WINDOW }, () => points({}));
  const responses = await Promise.all(
    Array.from({ length: MAX_PER_WINDOW + 3 }, (_, index) => post({ message: MESSAGE }, { "x-forwarded-for": `9.9.9.${index}, 5.5.5.5` })),
  );
  expect(responses.filter((response) => response.status === 200)).toHaveLength(MAX_PER_WINDOW);
  const refused = responses.find((response) => response.status === 429)!;
  expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
  const { error } = (await refused.json()) as { error: { code: string; message: string } };
  expect(error.code).toBe("rate_limited");
  expect(error.message).toBe("You have reached the limit of 10 AI tries in 10 minutes. Everyone on your internet connection shares it. Try again in 10 minutes.");
});

it("says how long to wait, for each kind of limit", () => {
  expect([1, 60, 61, 3_540, 3_600, 3_601, 86_400].map(waitInWords)).toEqual(["1 minute", "1 minute", "2 minutes", "59 minutes", "1 hour", "2 hours", "24 hours"]);
  const over = { ok: false, reason: "daily_limit", retryAfterSeconds: 7_200 } as const;
  expect(aiLimitMessage({ ...over, forEveryone: false })).toContain("60 AI tries a day");
  expect(aiLimitMessage({ ...over, forEveryone: true })).toBe("The AI has reached its limit for today, for all visitors. Try again in 2 hours.");
});

it("opens the limit again after the window, and has a daily limit for everyone", () => {
  const start = Date.parse("2030-01-01T00:00:00Z");
  for (let i = 0; i < MAX_PER_WINDOW; i++) expect(takeReview("a", start).ok).toBe(true);
  expect(takeReview("a", start).ok).toBe(false);
  expect(takeReview("a", start + 10 * 60_000).ok).toBe(true);
  for (let i = MAX_PER_WINDOW + 1; i < MAX_PER_DAY; i++) takeReview(`v${i}`, start);
  expect(takeReview("new", start)).toMatchObject({ ok: false, reason: "daily_limit", retryAfterSeconds: 86_400 });
  expect(takeReview("new", start + 86_400_000).ok).toBe(true);
});

it("keeps an answer with one very long quote or many points", async () => {
  const long = `we need a website ${"with many small details ".repeat(40)}`.trim();
  answers = [points({ quote: long }, ...Array.from({ length: 120 }, () => ({ topic: "background" as const, text: "small details", quote: "small details" })))];
  const response = await post({ message: `Hello, ${long}` });
  expect(response.status).toBe(200);
  const { extraction } = ReviewSuccessSchema.parse(await response.json());
  expect(extraction.points).toHaveLength(121);
  expect(long.startsWith(extraction.points[0]!.quote)).toBe(true);
});

describe("rewording the questions", () => {
  const QUESTIONS = [
    { id: "content", text: "Who will supply the text and images: you, me, or a mix of both?" },
    { id: "revisions", text: "How many rounds of changes do you expect?" },
    { id: "deadline", text: "When do you need this finished?" },
  ];
  const ask = async (body: unknown, headers: Record<string, string> = {}) => {
    const { POST: reword } = await import("@/app/api/questions/route");
    return reword(new Request("http://localhost/api/questions", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": `10.2.0.${visitor}`, ...headers },
      body: JSON.stringify(body),
    }));
  };

  it("keeps a better wording, and drops one that adds a fact, asks nothing or belongs to no question", async () => {
    answers = [says(JSON.stringify({ questions: [
      { id: "content", text: "Who will send the photos and text for your bakery website: you, me, or both?" },
      { id: "revisions", text: "Are two rounds of changes enough?" },
      { id: "deadline", text: "Tell me the date." },
      { id: "extra", text: "What is your budget?" },
    ] }))];
    const response = await ask({ message: `${MESSAGE} Mail owner@bakery.com`, questions: QUESTIONS });
    expect(response.status).toBe(200);
    expect(RewordSuccessSchema.parse(await response.json()).questions.map(({ id }) => id)).toEqual(["content"]);
    expect(calls[0]!.body.model).toBe("claude-haiku-5-5");
    expect(JSON.stringify(calls[0]!.body)).not.toContain("owner@");
    expect(logs.join()).not.toContain("bakery");
  });
  it("refuses another website, a wrong shape and an AI that is off", async () => {
    expect((await ask({ message: MESSAGE, questions: QUESTIONS }, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await ask({ message: MESSAGE, questions: [] })).status).toBe(400);
    vi.stubEnv("AI_MODE", "off");
    expect(await codeOf(await ask({ message: MESSAGE, questions: QUESTIONS }))).toBe("ai_off");
    expect(calls).toHaveLength(0);
  });
  it("answers 502 when the AI fails, and limits one visitor", async () => {
    for (let i = 0; i < MAX_PER_WINDOW; i++) {
      answers = [fails(400)];
      expect((await ask({ message: MESSAGE, questions: QUESTIONS })).status).toBe(502);
    }
    expect((await ask({ message: MESSAGE, questions: QUESTIONS })).status).toBe(429);
  });
});

it("stops one visitor from using up the day for everyone", () => {
  const start = Date.parse("2031-01-01T00:00:00Z");
  const at = (index: number) => start + Math.floor(index / MAX_PER_WINDOW) * 10 * 60_000;
  for (let i = 0; i < MAX_PER_ADDRESS_PER_DAY; i++) expect(takeReview("greedy", at(i)).ok).toBe(true);
  expect(takeReview("greedy", at(MAX_PER_ADDRESS_PER_DAY))).toMatchObject({ ok: false, reason: "daily_limit", forEveryone: false });
  expect(takeReview("other", at(MAX_PER_ADDRESS_PER_DAY)).ok).toBe(true);
  expect(takeReview("greedy", start + 86_400_000).ok).toBe(true);
});
