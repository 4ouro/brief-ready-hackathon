import { createHash } from "node:crypto";
import { MongoClient } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PROJECT_SECRET_HEADER, ReviewErrorSchema } from "@/lib/contract";
import { newDraft, SavedProjectSchema, type Draft } from "@/lib/draft";

type Route = typeof import("@/app/api/projects/route");
/** A throwaway database, never the one in .env. See README.md. */
const TEST_URI = process.env.TEST_MONGODB_URI;
const DAY = 86_400_000;

const DRAFT: Draft = {
  ...newDraft("Hello, we need a website. Our secret-bakery opens soon.", null, "The AI is off."),
  // Keys like these would be commands or paths if the draft were stored as fields.
  labels: { "$set": "confirmed", "a.b": "unclear" },
  edits: { "p-1": "Ein Café 🍰" },
};

const logs: string[] = [];
let visitor = 0;
const call = (body?: unknown, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/projects", {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `10.1.0.${visitor}`, ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
const withSecret = (secret: string) => call(undefined, { [PROJECT_SECRET_HEADER]: secret });
const codeOf = async (response: Response) => ReviewErrorSchema.parse(await response.json()).error.code;

/** A fresh copy of the server, so each group gets its own connection. */
async function loadRoute(uri: string): Promise<Route> {
  vi.resetModules();
  vi.stubEnv("AI_MODE", "off");
  vi.stubEnv("MONGODB_URI", uri);
  return import("@/app/api/projects/route");
}

beforeAll(() => {
  for (const level of ["info", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation((line) => void logs.push(line));
});
beforeEach(() => {
  logs.length = 0;
  visitor++;
});

describe("without a database", () => {
  it("says that saving is off", async () => {
    const route = await loadRoute("");
    for (const response of [await route.POST(call({ draft: DRAFT })), await route.GET(withSecret("a".repeat(43)))]) {
      expect(response.status).toBe(503);
      expect(await codeOf(response)).toBe("save_off");
    }
  });

  it("refuses wrong input before it touches the database", async () => {
    // Nothing listens on this port, so reaching the database would give 503 instead.
    const route = await loadRoute("mongodb://127.0.0.1:1/");
    const cases: [Request, number][] = [
      [call("not json"), 400],
      [call({ draft: { ...DRAFT, version: 2 } }), 400],
      [call({ draft: DRAFT }, { "content-type": "text/plain" }), 415],
      [call({ draft: DRAFT }, { "sec-fetch-site": "cross-site" }), 403],
      [call({ draft: { ...DRAFT, message: "x".repeat(300_000) } }), 413],
      [call({ draft: { ...DRAFT, message: "x".repeat(200_000) } }), 400],
      [call({ draft: { ...DRAFT, message: "\u0001" } }), 400],
    ];
    for (const [request, status] of cases) expect((await route.POST(request)).status).toBe(status);
    for (const secret of ["", "short", "a".repeat(42) + "$"]) expect((await route.GET(withSecret(secret))).status).toBe(404);
  });

  it("answers in a few seconds when the database is down, and logs why without the draft", async () => {
    const route = await loadRoute("mongodb://127.0.0.1:1/");
    const response = await route.POST(call({ draft: DRAFT }));
    expect(response.status).toBe(503);
    expect(await codeOf(response)).toBe("save_failed");
    expect(logs.join()).toContain("MongoServerSelectionError");
    expect(logs.join()).not.toContain("secret-bakery");
  }, 9_000);

  it("limits one visitor", async () => {
    const route = await loadRoute("mongodb://127.0.0.1:1/");
    const responses = await Promise.all(Array.from({ length: 33 }, () => route.GET(withSecret("bad"))));
    expect(responses.filter((response) => response.status === 429)).toHaveLength(3);
  });

  it("rejects a wrong address at startup and does not show it", async () => {
    vi.resetModules();
    vi.stubEnv("MONGODB_URI", "postgres://user:hunter2@host");
    const { readConfig } = await import("@/server/config");
    expect(readConfig).toThrow(/mongodb/);
    expect(readConfig).not.toThrow(/hunter2/);
  });
});

describe.skipIf(!TEST_URI)("with a real MongoDB", () => {
  let route: Route;
  const direct = new MongoClient(TEST_URI ?? "mongodb://unused");
  const rows = () => direct.db("briefready").collection<{ _id: string; draft: string; expiresAt: Date }>("projects");
  const idOf = (secret: string) => createHash("sha256").update(secret).digest("hex");
  const save = async (draft = DRAFT) => {
    const response = await route.POST(call({ draft }));
    expect(response.status).toBe(201);
    return (await response.json()) as { secret: string; expiresAt: string };
  };

  beforeAll(async () => {
    route = await loadRoute(TEST_URI!);
  });
  afterAll(() => direct.close());

  it("saves, opens and deletes, and a second delete finds nothing", async () => {
    const { secret, expiresAt } = await save();
    const opened = SavedProjectSchema.parse(await (await route.GET(withSecret(secret))).json());
    expect(opened).toEqual({ draft: DRAFT, expiresAt });
    expect(Date.parse(expiresAt) - Date.now()).toBeGreaterThan(29.9 * DAY);

    expect((await route.DELETE(withSecret(secret))).status).toBe(204);
    expect((await route.DELETE(withSecret(secret))).status).toBe(404);
    expect((await route.GET(withSecret(secret))).status).toBe(404);
  });

  it("stores only the hash of the secret and a masked message, and logs neither", async () => {
    const { secret } = await save({ ...DRAFT, message: "Write to anna@secret-bakery.com about the website" });
    const row = await rows().findOne({ _id: idOf(secret) });
    expect(row!.draft).not.toContain("anna@");
    expect(JSON.stringify(row)).not.toContain(secret);
    expect(logs.join()).not.toContain(secret);
    expect(logs.join()).not.toContain("bakery");
  });

  it("keeps saves apart when they arrive at the same moment", async () => {
    const saved = await Promise.all(Array.from({ length: 10 }, () => save()));
    expect(new Set(saved.map(({ secret }) => secret)).size).toBe(10);
  });

  it("deletes once when two deletes arrive at the same moment", async () => {
    const { secret } = await save();
    const statuses = (await Promise.all([1, 2].map(() => route.DELETE(withSecret(secret))))).map(({ status }) => status);
    expect(statuses.sort()).toEqual([204, 404]);
  });

  it("does not open an expired project that MongoDB has not removed yet", async () => {
    const { secret } = await save();
    await rows().updateOne({ _id: idOf(secret) }, { $set: { expiresAt: new Date(Date.now() - 1) } });
    expect((await route.GET(withSecret(secret))).status).toBe(404);
  });

  it("refuses a stored project with an unknown shape instead of guessing", async () => {
    const { secret } = await save();
    await rows().updateOne({ _id: idOf(secret) }, { $set: { draft: '{"version":99}' } });
    expect((await route.GET(withSecret(secret))).status).toBe(503);
    expect(logs.join()).toContain("unknown_shape");
  });

  it("tells MongoDB to remove old projects by itself", async () => {
    await save();
    expect(await rows().indexes()).toContainEqual(expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }));
  });
});
