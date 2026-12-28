import { expect, it } from "vitest";
import { answerDecision, briefAsText, buildBrief, checklistAsText, DraftSchema, editLine, newDraft, questionsAsText } from "@/lib/draft";
import { buildReview } from "@/lib/rules/review";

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
  expect(text).toContain("- Deadline: To be confirmed");
});

it("never copies a quiet guess into the brief, checklist or questions", () => {
  const review = buildReview(start.message, start.extraction, start);
  const everything = [briefAsText(briefOf(start)), checklistAsText(briefOf(start)), questionsAsText(review.questions)].join("\n");
  expect(review.quietGuesses.length).toBeGreaterThan(0);
  for (const { guess } of review.quietGuesses) expect(everything).not.toContain(guess);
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
  expect(briefAsText(briefOf(editLine(answered, "answer-deadline", "")))).toContain("Deadline: To be confirmed");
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
