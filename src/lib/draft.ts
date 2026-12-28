import { z } from "zod";
import { ExtractionSchema, type Topic } from "@/lib/contract";
import { DECISION_IDS, PROJECT_TYPES, type Decision, type DecisionId } from "@/lib/rules/decisions";
import type { Question, Review } from "@/lib/rules/review";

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
  message: z.string().min(1),
  extraction: ExtractionSchema.nullable(),
  /** Why the AI was not used, in words for the page. Null when it was. */
  aiNote: z.string().nullable(),
  type: z.enum(PROJECT_TYPES).nullable(),
  labels: z.record(z.string(), z.enum(["confirmed", "unclear"])),
  answers: z.partialRecord(z.enum(DECISION_IDS), LINE),
  clearWords: z.array(z.string()),
  edits: z.record(z.string(), LINE),
  removed: z.array(z.string()),
  added: z.array(z.object({ id: z.string(), section: z.enum(SECTIONS), text: LINE })),
});
export type Draft = z.infer<typeof DraftSchema>;

/** What the browser sends to save a project, and what it gets back when it opens one. */
export const SaveRequestSchema = z.object({ draft: DraftSchema });
export const SavedProjectSchema = z.object({ draft: DraftSchema, expiresAt: z.iso.datetime() });
export type SavedProject = z.infer<typeof SavedProjectSchema>;

export function newDraft(message: string, extraction: Draft["extraction"], aiNote: string | null): Draft {
  return {
    version: 1, message, extraction, aiNote,
    type: null, labels: {}, answers: {}, clearWords: [], edits: {}, removed: [], added: [],
  };
}

export type BriefLine = {
  id: string;
  text: string;
  /** Who stands behind the line. Only "client" lines passed every rule. */
  from: "client" | "edited" | "you";
  quote?: string;
};
export type BriefSection = { section: Section; lines: BriefLine[]; open: Decision[] };

export const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const answerLineId = (id: DecisionId) => `answer-${id}`;

/** The brief: confirmed points and the user's own lines. Everything else shows as "To be confirmed". */
export function buildBrief(review: Review, draft: Draft): BriefSection[] {
  const lines = new Map<Section, BriefLine[]>(SECTIONS.map((section) => [section, []]));

  for (const point of review.confirmed) {
    if (draft.removed.includes(point.id)) continue;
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
    open: review.open.filter((decision) => SECTION_OF[decision.id] === section),
  }));
}

/** Changes one line of the brief. Empty text removes the line. */
export function editLine(draft: Draft, id: string, text: string): Draft {
  const next = text.trim();
  if (id.startsWith("answer-")) {
    const decision = z.enum(DECISION_IDS).parse(id.slice("answer-".length));
    return answerDecision(draft, decision, next);
  }
  if (draft.added.some((line) => line.id === id)) {
    return {
      ...draft,
      added: next ? draft.added.map((line) => (line.id === id ? { ...line, text: next } : line)) : draft.added.filter((line) => line.id !== id),
    };
  }
  return next ? { ...draft, edits: { ...draft.edits, [id]: next } } : { ...draft, removed: [...draft.removed, id] };
}

export function answerDecision(draft: Draft, id: DecisionId, text: string): Draft {
  const answers = { ...draft.answers };
  if (text.trim()) answers[id] = text.trim();
  else delete answers[id];
  return { ...draft, answers };
}

/** The checklist is the first two parts of the brief, so an edit there changes both. */
export const checklistLines = (brief: BriefSection[]) =>
  brief.filter(({ section }) => section === "deliver" || section === "features").flatMap(({ lines }) => lines);

export function briefAsText(brief: BriefSection[]): string {
  const parts = brief
    .filter(({ lines, open }) => lines.length > 0 || open.length > 0)
    .map(({ section, lines, open }) =>
      [SECTION_TITLE[section], ...lines.map((line) => `- ${line.text}`), ...open.map((decision) => `- ${decision.label}: To be confirmed`)].join("\n"),
    );
  return ["Project brief", ...parts].join("\n\n");
}

export const checklistAsText = (brief: BriefSection[]) =>
  ["Deliverables checklist", ...checklistLines(brief).map((line) => `[ ] ${line.text}`)].join("\n");

export const TOP_QUESTIONS = 7;

export const questionsAsText = (questions: Question[]) =>
  [
    "Thanks for your message. Before I can quote, could you answer these?",
    "",
    ...questions.map((question, index) => `${index + 1}. ${question.text}`),
  ].join("\n");
