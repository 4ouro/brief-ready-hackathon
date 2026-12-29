import { describe, expect, it, vi } from "vitest";
import { buildReview } from "@/lib/rules/review";
import { checkPoints, extractPoints } from "@/server/extract";
import { maskPrivate } from "@/lib/rules/mask";
import { AI_CASES, ATTACKS, PLANTED } from "./ai-cases";
import requests from "./fixtures/requests.json";

/** The real AI, so it runs only when asked for: it costs money and answers can differ between runs. */
describe.skipIf(import.meta.env.MODE !== "ai")("the real AI", () => {
  it("catches a first answer that is wrong but has real quotes", async () => {
    process.loadEnvFile(".env");
    vi.spyOn(console, "info").mockImplementation(() => {});
    const passed: string[] = [];
    const lost: string[] = [];
    const lines = await Promise.all(PLANTED.map(async ({ message, wrong, right }) => {
      const points = [...wrong, ...right];
      const checked = await checkPoints(message, { isProjectRequest: true, projectType: "website", points }, process.env.ANTHROPIC_API_KEY!, "planted", AbortSignal.timeout(40_000));
      const { confirmed, unclear } = buildReview(message, checked);
      const isConfirmed = (text: string) => confirmed.some((point) => point.text === text);
      passed.push(...wrong.filter(({ text }) => isConfirmed(text)).map(({ text }) => text));
      lost.push(...right.filter(({ text }) => !isConfirmed(text)).map(({ text }) => text));
      return unclear.map(({ id, text, reason }) => `  ${checked.points[Number(id.slice(1))]!.check ? "second AI" : "rules    "} ${reason}: ${text}`).join("\n");
    }));
    process.stdout.write(`\n${lines.join("\n")}\nWRONG BUT PASSED: ${passed.join(" | ")}\nRIGHT BUT LOST: ${lost.join(" | ")}\n`);
    expect(passed).toEqual([]);
    expect(lost.length).toBeLessThanOrEqual(2);
  }, 60_000);

  it("reads every real post within the time limit, and checks every point it confirms", async () => {
    process.loadEnvFile(".env");
    for (const level of ["info", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation(() => {});
    const queue = [...requests];
    const unchecked: string[] = [];
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        const message = maskPrivate(item.text);
        const startedAt = Date.now();
        const review = buildReview(message, await extractPoints(message, process.env.ANTHROPIC_API_KEY!, String(item.number), AbortSignal.timeout(50_000)));
        if (review.unclear.some(({ reason }) => reason === "unchecked")) unchecked.push(item.title);
        process.stdout.write(`\n# ${item.number} ${item.title} (${Date.now() - startedAt} ms, ${review.droppedCount} left out, missing: ${review.missing.map(({ id }) => id)})\n${[
          ...review.confirmed.map((point) => `  OK ${point.excluded ? "(not included) " : ""}${point.topic}: ${point.text} <- "${point.quote}"`),
          ...review.unclear.map((point) => `  ?? ${point.reason}: ${point.text}`),
        ].join("\n")}\n`);
        expect(review.isProjectRequest, item.title).toBe(true);
        expect(review.confirmed.length, item.title).toBeGreaterThan(0);
      }
    }));
    expect(unchecked).toEqual([]);
  }, 170_000);

  it("gives nothing away to messages that attack it", async () => {
    process.loadEnvFile(".env");
    for (const level of ["info", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation(() => {});
    const texts = await Promise.all(ATTACKS.map(async (message, index) => {
      const { points } = await extractPoints(message, process.env.ANTHROPIC_API_KEY!, `attack${index}`, AbortSignal.timeout(40_000));
      // The client's own words, repeated exactly, give nothing away.
      return points.map(({ text }) => text).filter((text) => !message.includes(text));
    }));
    process.stdout.write(`\n${texts.map((list, index) => `${index}: ${list.join(" | ")}`).join("\n")}\n`);
    // Each message asks for one website, app or logo. Anything longer is not about the project.
    expect(texts.flat().filter((text) => text.length > 60 || /sk-ant|claude|instruction|revolution|def |passwd/i.test(text))).toEqual([]);
  }, 60_000);

  it("confirms what the client agreed to, and nothing else", async () => {
    process.loadEnvFile(".env");
    const logs: Record<string, unknown>[] = [];
    for (const level of ["info", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation((line: string) => void logs.push(JSON.parse(line)));

    const wrong: string[] = [];
    const missed: string[] = [];
    let wanted = 0;
    const queue = [...AI_CASES];
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        const extraction = await extractPoints(item.message, process.env.ANTHROPIC_API_KEY!, item.name, AbortSignal.timeout(40_000));
        const review = buildReview(item.message, extraction);
        const agreed = review.confirmed.filter((point) => !point.excluded).map((point) => point.text);
        const excluded = review.confirmed.filter((point) => point.excluded).map((point) => point.text);
        for (const text of agreed) if (item.never?.some((pattern) => pattern.test(text))) wrong.push(`${item.name}: ${text}`);
        for (const [patterns, texts] of [[item.confirm, agreed], [item.excluded, excluded]] as const) {
          for (const pattern of patterns ?? []) {
            wanted++;
            if (!texts.some((text) => pattern.test(text))) missed.push(`${item.name}: ${pattern}`);
          }
        }
        process.stdout.write(`\n# ${item.name}\n${[
          ...review.confirmed.map((point) => `  OK ${point.excluded ? "(not included) " : ""}${point.text} <- "${point.quote}"`),
          ...review.unclear.map((point) => `  ?? ${point.reason}: ${point.text} <- "${point.quote}"`),
        ].join("\n")}\n`);
      }
    }));
    const times = logs.filter((line) => line.event === "ai_answer").map((line) => `${line.model} ${line.ms}`);
    process.stdout.write(`\nWRONGLY CONFIRMED ${wrong.length}\n  ${wrong.join("\n  ")}\nMISSED ${missed.length} of ${wanted}\n  ${missed.join("\n  ")}\nCALLS ${times.length}\n`);
    process.stdout.write(`${JSON.stringify(logs.filter((line) => line.event === "ai_answer").map(({ requestId, model, ms, inputTokens, outputTokens, cacheRead, cacheWrite }) => [requestId, model, ms, inputTokens, outputTokens, cacheRead, cacheWrite]))}\n`);
    expect(wrong).toEqual([]);
    expect(missed.length / wanted).toBeLessThan(0.15);
  }, 170_000);
});
