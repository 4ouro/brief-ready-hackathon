import { z } from "zod";
import { ExtractionSchema, MAX_RAW_LENGTH, type Topic } from "@/lib/contract";
import { DECISION_IDS, PROJECT_TYPES, type DecisionId } from "@/lib/rules/decisions";
import { maskPrivate } from "@/lib/rules/mask";
import { rivalsOf, type Question, type Review } from "@/lib/rules/review";
import type { Span } from "@/lib/rules/text";
import { findVagueWords } from "@/lib/rules/vague";

export const SECTIONS = ["deliver", "features", "purpose", "deadline", "content", "terms", "done", "excluded"] as const;
export type Section = (typeof SECTIONS)[number];

export const SECTION_TITLE: Record<Section, string> = {
  deliver: "What to deliver",
  features: "What it should do",
  purpose: "Purpose and background",
  deadline: "Deadline",
  content: "Who supplies what",
  terms: "Limits and terms",
  done: "How finished work is checked",
  excluded: "Not included",
};

const SECTION_OF: Record<Topic, Section> = {
  deliverable: "deliver", pages: "deliver", platforms: "deliver", formats: "deliver",
  feature: "features", accounts: "features", languages: "features",
  purpose: "purpose", background: "purpose",
  deadline: "deadline",
  content: "content",
  constraint: "terms", budget: "terms", revisions: "terms",
  done: "done",
};

const LINE = z.string().max(1_000);

/** Everything kept on the device. The review, brief and questions are worked out from it each time. */
export const DraftSchema = z.object({
  version: z.literal(1),
  message: z.string().min(1).max(MAX_RAW_LENGTH),
  extraction: ExtractionSchema.nullable(),
  /** Why the last AI try failed, in words for the page. Null when it worked. */
  aiNote: z.string().nullable(),
  type: z.enum(PROJECT_TYPES).nullable(),
  labels: z.record(z.string(), z.enum(["confirmed", "unclear"])),
  answers: z.partialRecord(z.enum(DECISION_IDS), LINE),
  clearWords: z.array(z.string()),
  edits: z.record(z.string(), LINE),
  added: z.array(z.object({ id: z.string(), section: z.enum(SECTIONS), text: LINE })),
  /** Better words for a question, found by the question's own text. A question that changes loses them. */
  wording: z.record(z.string(), LINE).default({}),
  /** The user's name for the project. It heads the brief and names the PDF. */
  name: z.string().max(80).default(""),
});
export type Draft = z.infer<typeof DraftSchema>;

/**
 * What the browser sends to save a project, and what it gets back when it opens one.
 * The message is masked again for callers that did not, and checked after that, so everything saved can be opened.
 */
export const SaveRequestSchema = z.object({
  draft: DraftSchema.extend({ message: DraftSchema.shape.message.transform(maskPrivate).pipe(DraftSchema.shape.message) }),
});
export const SavedProjectSchema = z.object({ draft: DraftSchema, expiresAt: z.iso.datetime() });
export type SavedProject = z.infer<typeof SavedProjectSchema>;

export function newDraft(message: string, extraction: Draft["extraction"], aiNote: string | null): Draft {
  return {
    version: 1, message, extraction, aiNote,
    type: null, labels: {}, answers: {}, clearWords: [], edits: {}, added: [], wording: {}, name: "",
  };
}

export type BriefLine = {
  id: string;
  text: string;
  /** Who stands behind the line. Only "client" lines passed every rule. */
  from: "client" | "edited" | "you";
  quote?: string;
};
export type BriefSection = { section: Section; lines: BriefLine[]; open: { id: string; label: string }[] };

export const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const quoteAll = (words: string[] = []) => words.map((word) => `"${word}"`).join(", ");
const answerLineId = (id: DecisionId) => `answer-${id}`;

/** The brief: confirmed points and the user's own lines. Everything else shows as "To be confirmed". */
export function buildBrief(review: Review, draft: Draft): BriefSection[] {
  const lines = new Map<Section, BriefLine[]>(SECTIONS.map((section) => [section, []]));

  for (const point of review.confirmed) {
    const edit = draft.edits[point.id];
    lines.get(point.excluded ? "excluded" : SECTION_OF[point.topic])!.push({
      id: point.id,
      text: edit ?? capitalise(point.text),
      from: edit !== undefined ? "edited" : point.labelledByUser ? "you" : "client",
      quote: point.quote,
    });
  }
  for (const id of DECISION_IDS) {
    const answer = draft.answers[id];
    if (answer) lines.get(SECTION_OF[id])!.push({ id: answerLineId(id), text: answer, from: "you" });
  }
  for (const { id, section, text } of draft.added) lines.get(section)!.push({ id, text, from: "you" });

  return SECTIONS.map((section) => ({
    section,
    lines: lines.get(section)!,
    open: [
      ...review.open.filter((decision) => SECTION_OF[decision.id] === section).map(({ id, label, said }) => ({
        id,
        // The heading already says it when both are the same.
        label: label === SECTION_TITLE[section] ? quoteAll(said) : [label, said && `(${quoteAll(said)})`].filter(Boolean).join(" "),
      })),
      // In the client's own words, because the AI's words for an unclear point are not proven.
      // A line the user took out stays out. It is still asked.
      ...review.loose
        .filter((point) => point.reason !== "user" && (point.excluded ? "excluded" : SECTION_OF[point.topic]) === section)
        .map((point) => ({ id: point.id, label: `"${point.quote.replace(/\s+/g, " ")}"` })),
    ],
  }));
}

/** The parts of the message that are clear, in order and without overlaps. Vague words inside them stay out, because we still ask about them. */
export function clearSpans(message: string, review: Review): Span[] {
  const clear = new Uint8Array(message.length);
  for (const { span } of review.confirmed) clear.fill(1, span.start, span.end);
  for (const { spans } of review.vagueWords) for (const span of spans) clear.fill(0, span.start, span.end);
  const found: Span[] = [];
  for (let start = clear.indexOf(1); start !== -1; ) {
    const next = clear.indexOf(0, start);
    const end = next === -1 ? message.length : next;
    const text = message.slice(start, end);
    // Without the spaces around it, so the colour does not hang over the edge of a word.
    if (text.trim()) found.push({ start: start + text.length - text.trimStart().length, end: start + text.trimEnd().length });
    start = clear.indexOf(1, end);
  }
  return found;
}

/** Changes one line of the brief. Empty text removes the line. A removed point becomes a question again, so it is not forgotten. */
export function editLine(draft: Draft, id: string, text: string): Draft {
  // A line stays one line, so the copied list looks like the one on the page.
  const next = text.trim().replace(/\s*\n\s*/g, " ");
  if (id.startsWith("answer-")) {
    const decision = z.enum(DECISION_IDS).parse(id.slice("answer-".length));
    return answerDecision(draft, decision, next);
  }
  if (draft.added.some((line) => line.id === id)) {
    const kind = id.startsWith("words-") && !next ? id.slice("words-".length) : null;
    return {
      ...draft,
      // Without its answer, the question about these vague words comes back.
      clearWords: kind ? draft.clearWords.filter((word) => !findVagueWords(draft.message).some((found) => found.word === word && found.kind === kind)) : draft.clearWords,
      added: next ? draft.added.map((line) => (line.id === id ? { ...line, text: next } : line)) : draft.added.filter((line) => line.id !== id),
    };
  }
  if (next) return { ...draft, edits: { ...draft.edits, [id]: next } };
  // The half-deleted text goes too, or it would come back when the point is confirmed again.
  const edits = { ...draft.edits };
  delete edits[id];
  return { ...draft, edits, labels: { ...draft.labels, [id]: "unclear" } };
}

export function answerDecision(draft: Draft, id: DecisionId, text: string): Draft {
  const answers = { ...draft.answers };
  if (text.trim()) answers[id] = text.trim();
  else delete answers[id];
  return { ...draft, answers };
}

/** Where the answer about vague words goes in the brief. The keys are the ids of the questions. */
const WORDS_LINE: Record<string, { section: Section; label: string }> = {
  "words-amount": { section: "deliver", label: "Amount" },
  "words-look": { section: "features", label: "Look" },
  "words-quality": { section: "done", label: "Quality" },
};

const wordsOf = (review: Review, id: string) => review.vagueWords.filter((word) => `words-${word.kind}` === id).map(({ word }) => word);

/** A short name for a question, close to the words that stand before its answer in the brief. */
export function questionName(review: Review, { id, text }: Question): string {
  const line = WORDS_LINE[id];
  if (line) return `${line.label} (${quoteAll(wordsOf(review, id))})`;
  const loose = review.loose.find((point) => point.id === id);
  return review.open.find((decision) => decision.id === id)?.label ?? (loose ? `"${loose.quote}"` : text);
}

/** Writes the answer to a question into the brief. The topic stands before it, because "no" alone says nothing there. */
export function answerQuestion(draft: Draft, review: Review, id: string, text: string): Draft {
  const decision = review.open.find((open) => open.id === id);
  if (decision) return answerDecision(draft, decision.id, decision.label === SECTION_TITLE[SECTION_OF[decision.id]] ? text : `${decision.label}: ${text}`);
  const line = WORDS_LINE[id];
  if (line) {
    const words = wordsOf(review, id);
    return {
      ...draft,
      clearWords: [...new Set([...draft.clearWords, ...words])],
      added: [...draft.added.filter((other) => other.id !== id), { id, section: line.section, text: `${line.label} (${quoteAll(words)}): ${text}` }],
    };
  }
  const point = review.loose.find((loose) => loose.id === id);
  if (!point) throw new Error(`No open question has the id ${id}. Reload the page and answer it again.`);
  const quote = point.quote.replace(/\s+/g, " ");
  return confirmPoint(draft, review, id, `"${quote.length > 160 ? `${quote.slice(0, 160)}\u2026` : quote}": ${text}`);
}

/** Confirms a point, in the user's own words when given. A point that cannot be true at the same time loses the user's confirmation. */
export function confirmPoint(draft: Draft, review: Review, id: string, words?: string): Draft {
  const rivals = rivalsOf(review, id);
  const labels = Object.fromEntries(Object.entries(draft.labels).filter(([other]) => !rivals.includes(other)));
  const text = words?.trim();
  return { ...draft, labels: { ...labels, [id]: "confirmed" }, edits: text ? { ...draft.edits, [id]: text } : draft.edits };
}

/** The checklist is the first two parts of the brief, so an edit there changes both. */
export const checklistLines = (brief: BriefSection[]) =>
  brief.filter(({ section }) => section === "deliver" || section === "features").flatMap(({ lines }) => lines);

export const openText = (label: string) => (label ? `${label}: To be confirmed` : "To be confirmed");
export const briefTitle = (name: string) => (name.trim() ? `Project brief: ${name.trim()}` : "Project brief");

export function briefAsText(brief: BriefSection[], name = ""): string {
  const parts = brief
    .filter(({ lines, open }) => lines.length > 0 || open.length > 0)
    .map(({ section, lines, open }) =>
      [SECTION_TITLE[section], ...lines.map((line) => `- ${line.text}`), ...open.map(({ label }) => `- ${openText(label)}`)].join("\n"),
    );
  return [briefTitle(name), ...parts].join("\n\n");
}

export const checklistAsText = (brief: BriefSection[]) =>
  ["Deliverables checklist", ...checklistLines(brief).map((line) => `[ ] ${line.text}`)].join("\n");

export const TOP_QUESTIONS = 7;

export const withWording = (questions: Question[], draft: Draft): Question[] =>
  questions.map((question) => ({ ...question, text: draft.wording[question.text] ?? question.text }));

export const questionsAsText = (questions: Question[]) =>
  [
    "Thanks for your message. Before I can quote, could you answer these?",
    "",
    ...questions.map((question, index) => `${index + 1}. ${question.text}`),
  ].join("\n");
