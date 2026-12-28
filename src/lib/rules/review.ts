import type { Extraction, Topic } from "@/lib/contract";
import { DECISIONS, EFFECTS, guessProjectType, type Decision, type DecisionId, type Effect, type ProjectType } from "./decisions";
import { sentenceAround, type Span } from "./text";
import { findVagueWords, type VagueKind, type VagueWord } from "./vague";
import { checkPoint, REASON_OF_CHECK, valuesIn, type UnclearReason } from "./verify";

export type Point = {
  id: string;
  topic: Topic;
  text: string;
  /** The client's own characters, cut from the message. */
  quote: string;
  span: Span;
  excluded: boolean;
  /** True when the user chose the label, not the rules. */
  labelledByUser: boolean;
};
export type UnclearPoint = Point & { reason: UnclearReason | "user" };
/** The message has words about this decision, but nothing proven. */
export type Mention = { decision: Decision; quote: string; span: Span };
export type Question = { id: string; effect: Effect; text: string };

/** What the user changed in the review. */
export type Choices = {
  type: ProjectType | null;
  labels: Record<string, "confirmed" | "unclear">;
  answers: Partial<Record<DecisionId, string>>;
  clearWords: string[];
};
export const NO_CHOICES: Choices = { type: null, labels: {}, answers: {}, clearWords: [] };

export type Review = {
  type: ProjectType;
  isProjectRequest: boolean;
  confirmed: Point[];
  unclear: UnclearPoint[];
  mentions: Mention[];
  vagueWords: VagueWord[];
  missing: Decision[];
  /** Decisions that still need the client: unclear, only mentioned, or missing. */
  open: Decision[];
  questions: Question[];
  quietGuesses: { decision: Decision; guess: string }[];
  /** Points left out because their quote is not in the message. */
  droppedCount: number;
};

/** Decisions with one right value. Two different values cannot both be true. */
const SINGLE_VALUE = new Set<Topic>(["pages", "deadline", "revisions"]);

const sameThing = (text: string) => text.toLowerCase().replace(/^(?:an?|the)\s+/, "");

function contradict(a: Point, b: Point): boolean {
  if (a.excluded !== b.excluded && sameThing(a.text) === sameThing(b.text)) return true;
  if (a.topic !== b.topic) return false;
  if (a.topic === "accounts") return a.excluded !== b.excluded;
  if (!SINGLE_VALUE.has(a.topic) || a.excluded || b.excluded) return false;
  const [first, second] = [valuesIn(a.quote), valuesIn(b.quote)];
  return !first.isSubsetOf(second) && !second.isSubsetOf(first);
}

/** Runs the rules on each point, applies the user's labels, then takes out contradictions and points the second AI doubts. */
function sortPoints(message: string, extraction: Extraction | null, labels: Choices["labels"]) {
  const confirmed: Point[] = [];
  const unclear: UnclearPoint[] = [];
  const doubts = new Map<Point, UnclearReason>();
  const seen = new Set<string>();
  let droppedCount = 0;

  extraction?.points.forEach((raw, index) => {
    const verdict = checkPoint(message, raw);
    if (verdict.status === "dropped") {
      droppedCount++;
      return;
    }
    const key = `${raw.topic}|${raw.stance}|${raw.text.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);

    const id = `p${index}`;
    const label = labels[id];
    const point: Point = {
      id,
      topic: raw.topic,
      text: raw.text,
      quote: message.slice(verdict.span.start, verdict.span.end),
      span: verdict.span,
      excluded: verdict.status === "excluded" || (verdict.status === "unclear" && raw.stance === "excluded"),
      labelledByUser: label !== undefined,
    };
    const doubt = raw.check ? REASON_OF_CHECK[raw.check] : "unchecked";
    if (doubt && !label) doubts.set(point, doubt);
    if (label === "confirmed" || (label === undefined && verdict.status !== "unclear")) confirmed.push(point);
    else unclear.push({ ...point, reason: label === "unclear" || verdict.status !== "unclear" ? "user" : verdict.reason });
  });

  // Doubtful points still count here, so a contradiction is never settled by the AI dropping one side.
  // A point the user confirmed stays. That is how the user settles a contradiction.
  const others = [...confirmed, ...unclear.filter((point) => !point.labelledByUser)];
  const conflicting = confirmed.filter(
    (point) => !point.labelledByUser && others.some((other) => other !== point && contradict(point, other)),
  );
  const doubtful = confirmed.filter((point) => doubts.has(point) && !conflicting.includes(point));
  return {
    confirmed: confirmed.filter((point) => !conflicting.includes(point) && !doubts.has(point)),
    unclear: [
      ...unclear,
      ...doubtful.map((point) => ({ ...point, reason: doubts.get(point)! })),
      ...conflicting.map((point) => ({ ...point, reason: "conflict" as const })),
    ],
    droppedCount,
  };
}

const quoted = (words: string[]) => new Intl.ListFormat("en", { type: "conjunction" }).format(words.map((word) => `"${word}"`));

/** Questions about vague words. Time words are left to the deadline question. */
function wordQuestions(words: VagueWord[]): Question[] {
  const of = (kind: VagueKind) => words.filter((word) => word.kind === kind).map((word) => word.word);
  const [look, quality, amount] = [of("look"), of("quality"), of("amount")];
  return [
    amount.length > 0 && { id: "words-amount", effect: "price" as const, text: `You wrote ${quoted(amount)}. How many do you have in mind?` },
    look.length > 0 && { id: "words-look", effect: "scope" as const, text: `You wrote ${quoted(look)}. Can you share one or two examples that look right to you?` },
    quality.length > 0 && { id: "words-quality", effect: "scope" as const, text: `You wrote ${quoted(quality)}. What should we check to know the result meets that?` },
  ].filter((question) => question !== false);
}

/**
 * Turns a message into a review. This is the only place where labels are decided.
 * With no extraction (AI off) nothing is confirmed, but gaps, vague words and questions still work.
 */
export function buildReview(message: string, extraction: Extraction | null, choices: Choices = NO_CHOICES): Review {
  const type = choices.type ?? extraction?.projectType ?? guessProjectType(message);
  const { confirmed, unclear, droppedCount } = sortPoints(message, extraction, choices.labels);
  const vagueWords = findVagueWords(message).filter((word) => !choices.clearWords.includes(word.word));

  const settled = new Set<Topic>(confirmed.map((point) => point.topic));
  const unclearTopics = new Set<Topic>(unclear.map((point) => point.topic));
  const open = DECISIONS.filter(
    (decision) => decision.types.includes(type) && !settled.has(decision.id) && !choices.answers[decision.id],
  );

  const mentions: Mention[] = [];
  const missing: Decision[] = [];
  for (const decision of open) {
    if (unclearTopics.has(decision.id)) continue;
    const match = decision.hint.exec(message);
    if (!match) {
      missing.push(decision);
      continue;
    }
    const span = sentenceAround(message, { start: match.index, end: match.index + match[0].length });
    mentions.push({ decision, span, quote: message.slice(span.start, span.end) });
  }

  // Unclear points that no checklist question covers. Vague ones are left to the questions about words.
  // Points that are not part of the project are not asked: they can be a joke or an order to the AI.
  const loosePoints = unclear.filter((point) => point.reason !== "vague" && point.reason !== "not-agreed" && !open.some((decision) => decision.id === point.topic));
  const questions: Question[] = [
    ...open.map(({ id, effect, question }) => ({ id, effect, text: question })),
    ...loosePoints.map((point) => ({
      id: point.id,
      effect: point.topic === "budget" ? ("price" as const) : ("scope" as const),
      text: `You wrote "${point.quote.replace(/\s+/g, " ")}". Can you tell me more about this?`,
    })),
    ...wordQuestions(vagueWords),
  ].sort((a, b) => EFFECTS.indexOf(a.effect) - EFFECTS.indexOf(b.effect));

  return {
    type,
    isProjectRequest: extraction?.isProjectRequest ?? true,
    confirmed,
    unclear,
    mentions,
    vagueWords,
    missing,
    open,
    questions,
    quietGuesses: missing.flatMap((decision) => (decision.quietGuess ? [{ decision, guess: decision.quietGuess }] : [])),
    droppedCount,
  };
}

/**
 * Judges the first AI's answer by the rules alone.
 * `weak`: it broke a rule that a better answer would not, or the message contradicts itself.
 * `toCheck`: the points that passed, as positions in the answer. Only these are worth a second look.
 */
export function judgeAnswer(message: string, answer: Extraction): { weak: boolean; toCheck: number[] } {
  const asIfAgreed = { ...answer, points: answer.points.map((point) => ({ ...point, check: "agreed" as const })) };
  const { droppedCount, unclear, confirmed } = buildReview(message, asIfAgreed);
  return {
    weak: droppedCount > 0 || unclear.some((point) => point.reason === "unproven-detail" || point.reason === "conflict"),
    toCheck: confirmed.map((point) => Number(point.id.slice(1))),
  };
}
