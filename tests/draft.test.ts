import { expect, it } from "vitest";
import { answerDecision, answerQuestion, briefAsText, buildBrief, checklistAsText, clearSpans, confirmPoint, DraftSchema, editLine, newDraft, questionsAsText, withWording } from "@/lib/draft";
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

it("marks the clear parts of the message once each, without the vague words inside them", () => {
  const message = "I need a modern website with 5 pages. Not sure about colours.";
  const point = { stance: "included", check: "agreed" } as const;
  const marked = (draft: typeof start) =>
    clearSpans(draft.message, buildReview(draft.message, draft.extraction, draft)).map(({ start: from, end }) => draft.message.slice(from, end));
  const draft = newDraft(message, {
    isProjectRequest: true, projectType: "website",
    points: [
      { ...point, topic: "deliverable", text: "a website", quote: "I need a modern website with 5 pages" },
      { ...point, topic: "pages", text: "5 pages", quote: "with 5 pages" },
    ],
  }, null);
  expect(marked(draft)).toEqual(["I need a", "website with 5 pages"]);
  expect(marked({ ...draft, clearWords: ["modern"] })).toEqual(["I need a modern website with 5 pages"]);
  // The message can end inside a clear part, and there can be nothing clear at all.
  expect(marked(start)).toEqual(["5 pages", "Our budget is $900"]);
  expect(marked({ ...draft, extraction: null })).toEqual([]);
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

it("writes each answer into the brief with its topic, and asks again when the answer is taken out", () => {
  const first = newDraft("We need a modern, fast website. Maybe a newsletter. Several photos.", {
    isProjectRequest: true, projectType: "website",
    points: [{ topic: "feature", stance: "unknown", text: "a newsletter", quote: "Maybe a newsletter" }],
  }, null);
  const review = (draft: typeof first) => buildReview(draft.message, draft.extraction, draft);
  const ids = (draft: typeof first) => review(draft).questions.map(({ id }) => id);
  expect(ids(first)).toEqual(expect.arrayContaining(["accounts", "deadline", "p0", "words-look", "words-quality", "words-amount"]));
  // Every question can be answered, and then nothing is left.
  let draft = first;
  for (const id of ids(first)) {
    draft = answerQuestion(draft, review(draft), id, "no");
    expect(ids(draft)).not.toContain(id);
  }
  expect(ids(draft)).toEqual([]);
  const brief = briefAsText(briefOf(draft));
  for (const line of ["- Visitor accounts: no", "Deadline\n- no", '- "Maybe a newsletter": no', '- Look ("modern"): no', '- Quality ("fast"): no', '- Amount ("several"): no']) expect(brief).toContain(line);
  expect(brief).not.toContain("To be confirmed");
  for (const line of briefOf(draft).flatMap(({ lines }) => lines)) draft = editLine(draft, line.id, "");
  expect(ids(draft).toSorted()).toEqual(ids(first).toSorted());
  expect(DraftSchema.parse(draft)).toEqual(draft);
});

it("refuses an answer to a question that is not open", () => {
  expect(() => answerQuestion(start, buildReview(start.message, start.extraction, start), "p99", "yes")).toThrow("p99");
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
