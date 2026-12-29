import { expect, it } from "vitest";
import { answerDecision, briefAsText, buildBrief, checklistAsText, confirmPoint, DraftSchema, editLine, newDraft, questionsAsText, withWording } from "@/lib/draft";
import { MAX_MESSAGE_LENGTH } from "@/lib/contract";
import { maskPrivate } from "@/lib/rules/mask";
import { buildReview } from "@/lib/rules/review";
import { AI_CASES } from "./ai-cases";
import requests from "./fixtures/requests.json";

const MESSAGE = "We need a website with 5 pages. Our budget is $900.";
const start = newDraft(MESSAGE, {
  isProjectRequest: true,
  projectType: "website",
  points: [
    { topic: "pages", stance: "included", text: "5 pages", quote: "5 pages", check: "agreed" },
    { topic: "budget", stance: "included", text: "a budget of $900", quote: "Our budget is $900", check: "agreed" },
    { topic: "deadline", stance: "included", text: "done in 2 weeks", quote: "in 2 weeks", check: "agreed" },
  ],
}, null);
const briefOf = (draft: typeof start) => buildBrief(buildReview(draft.message, draft.extraction, draft), draft);

it("puts only proven points in the brief and marks the rest", () => {
  const text = briefAsText(briefOf(start));
  expect(text).toContain("- 5 pages");
  expect(text).toContain("- A budget of $900");
  expect(text).not.toContain("2 weeks");
  expect(text).toContain("Deadline\n- To be confirmed");
});

it("never copies a quiet guess into the brief, checklist or questions", () => {
  const review = buildReview(start.message, start.extraction, start);
  const everything = [briefAsText(briefOf(start)), checklistAsText(briefOf(start)), questionsAsText(review.questions)].join("\n");
  const guesses = review.missing.flatMap(({ quietGuess }) => quietGuess ?? []);
  expect(guesses.length).toBeGreaterThan(0);
  for (const guess of guesses) expect(everything).not.toContain(guess);
});

it("shows an unclear wish in the brief as open, in the client's words, until the user takes it out", () => {
  const draft = newDraft("We need a website. Maybe a newsletter.", {
    isProjectRequest: true, projectType: "website",
    points: [{ topic: "feature", stance: "unknown", text: "a weekly newsletter", quote: "Maybe a newsletter" }],
  }, null);
  expect(briefAsText(briefOf(draft))).toContain('- "Maybe a newsletter": To be confirmed');
  expect(checklistAsText(briefOf(draft))).not.toContain("newsletter");
  expect(briefAsText(briefOf(editLine(draft, "p0", "")))).not.toContain("newsletter");
});

it("uses better words only for the question they were made for", () => {
  const question = { id: "content", effect: "price" as const, text: "Who writes?" };
  const draft = { ...start, wording: { "Who writes?": "Who writes the cake texts?" } };
  expect(withWording([question, { ...question, text: "Who draws?" }], draft).map(({ text }) => text)).toEqual(["Who writes the cake texts?", "Who draws?"]);
});

it("never holds two confirmed answers that exclude each other", () => {
  const draft = newDraft("We need 5 pages. Actually make it 8 pages.", {
    isProjectRequest: true, projectType: "website",
    points: [
      { topic: "pages", stance: "included", text: "5 pages", quote: "need 5 pages", check: "agreed" },
      { topic: "pages", stance: "included", text: "8 pages", quote: "make it 8 pages", check: "agreed" },
    ],
  }, null);
  const review = (value: typeof draft) => buildReview(value.message, value.extraction, value);
  const first = confirmPoint(draft, review(draft), "p0");
  const second = confirmPoint(first, review(first), "p1");
  expect(review(second).confirmed.map(({ text }) => text)).toEqual(["8 pages"]);
  expect(briefAsText(briefOf(second))).not.toContain("5 pages");
});

it("puts the user's words about an unclear point in the brief, marked as theirs", () => {
  const draft = newDraft("We need a website. Maybe a newsletter.", {
    isProjectRequest: true, projectType: "website",
    points: [{ topic: "feature", stance: "unknown", text: "a newsletter", quote: "Maybe a newsletter" }],
  }, null);
  const answered = confirmPoint(draft, buildReview(draft.message, draft.extraction, draft), "p0", " A monthly newsletter ");
  expect(briefOf(answered).flatMap(({ lines }) => lines)).toMatchObject([{ text: "A monthly newsletter", from: "edited" }]);
  expect(briefAsText(briefOf(editLine(answered, "p0", "")))).not.toContain("monthly");
});

it("heads the brief with the project's name", () => {
  expect(briefAsText(briefOf(start), " Sara's studio ")).toMatch(/^Project brief: Sara's studio\n/);
});

it("opens a draft that was saved before questions could be reworded or projects had a name", () => {
  expect(DraftSchema.parse({ ...start, wording: undefined, name: undefined })).toEqual(start);
});

it("marks edited and answered lines as the user's", () => {
  const draft = answerDecision(editLine(start, "p0", "Six pages"), "deadline", "1 March");
  const lines = briefOf(draft).flatMap((section) => section.lines);
  expect(lines.find((line) => line.id === "p0")).toMatchObject({ text: "Six pages", from: "edited" });
  expect(lines.find((line) => line.id === "answer-deadline")).toMatchObject({ text: "1 March", from: "you" });
});

it("removes a line when it is emptied, and puts an answered decision back to open", () => {
  expect(briefAsText(briefOf(editLine(start, "p0", " ")))).not.toContain("- 5 pages");
  const answered = answerDecision(start, "deadline", "1 March");
  expect(briefAsText(briefOf(editLine(answered, "answer-deadline", "")))).toContain("Deadline\n- To be confirmed");
});

it("asks about a removed point instead of forgetting it", () => {
  const draft = editLine(start, "p0", "");
  expect(briefAsText(briefOf(draft))).toContain("Pages: To be confirmed");
  expect(buildReview(draft.message, draft.extraction, draft).questions.map(({ id }) => id)).toContain("pages");
});

it("does not bring back half-deleted text when a removed point is confirmed again", () => {
  const removed = editLine(editLine(start, "p0", "5"), "p0", "");
  expect(briefAsText(briefOf({ ...removed, labels: { p0: "confirmed" } }))).toContain("- 5 pages");
});

it("keeps an edited line on one line", () => {
  expect(briefAsText(briefOf(editLine(start, "p0", "Shop\n\nBlog")))).toContain("- Shop Blog");
});

it("limits the size of the message, and still opens an old draft with removed lines", () => {
  expect(DraftSchema.safeParse({ ...start, message: "a".repeat(250_000) }).success).toBe(false);
  expect(DraftSchema.safeParse({ ...start, removed: ["p0"] }).success).toBe(true);
});

it("survives being saved and loaded, and rejects a damaged draft", () => {
  const draft = answerDecision(start, "deadline", "1 March");
  expect(DraftSchema.parse(JSON.parse(JSON.stringify(draft)))).toEqual(draft);
  expect(DraftSchema.safeParse({ ...draft, version: 2 }).success).toBe(false);
  expect(DraftSchema.safeParse({ ...draft, extraction: { points: "x" } }).success).toBe(false);
});

/** Real posts from Freelancer.com and the difficult made-up messages. */
const TEST_SET = [...requests.map(({ title, text }) => [title, text] as const), ...AI_CASES.map(({ name, message }) => [name, message] as const)];
it.each(TEST_SET)("gives a usable result without the AI, with no guess in the brief: %s", (_, text) => {
  const message = maskPrivate(text);
  expect(message.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
  const review = buildReview(message, null);
  const brief = briefAsText(buildBrief(review, newDraft(message, null, null)));
  expect(review.confirmed).toEqual([]);
  expect(review.questions.length).toBeGreaterThan(3);
  expect(brief).toContain("To be confirmed");
  for (const { quietGuess } of review.missing) if (quietGuess) expect(brief + questionsAsText(review.questions)).not.toContain(quietGuess);
});
