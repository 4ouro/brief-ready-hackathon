import type { Extraction, Topic } from "@/lib/contract";
import { DECISIONS, EFFECTS, guessProjectType, isAbout, stillOpen, type Decision, type DecisionId, type Effect, type ProjectType } from "./decisions";
import { findQuotes, sentenceAround, type Span } from "./text";
import { findVagueWords, type VagueKind, type VagueWord } from "./vague";
import { checkPoint, correctionAt, REASON_OF_CHECK, valuesIn, withoutReplaced, type Correction, type UnclearReason } from "./verify";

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
  /** Unclear points that no checklist decision covers. Each one is asked, and shown in the brief as open. */
  loose: UnclearPoint[];
  /** How much of the checklist for this type of project is settled. */
  progress: { settled: number; total: number };
  /** Points left out because their quote is not in the message. */
  droppedCount: number;
};

/** Decisions with one right value. Two different values cannot both be true. */
const SINGLE_VALUE = new Set<Topic>(["pages", "deadline", "revisions"]);

const MONEY = /[$\u20ac\u00a3\u20b9]\s?\d|\d\s?(?:k\b|dollars?|euros?|pounds?|rupees?|usd|eur|gbp|inr|rs\b)|\b(?:usd|eur|gbp|inr|rs\.?)\s?\d/i;
/** Money for one part of the work or one moment, so it can stand beside a total. */
const PART_OF_PRICE = /\b(?:deposit|up ?front|advance|per|each|every|monthly|yearly|hourly|weekly|milestones?|instal+ments?|first|rest|remaining|extra|hosting|domain|bonus|on delivery)\b|%/i;

const sameThing = (text: string) => text.toLowerCase().replace(/^(?:an?|the)\s+/, "");

function differ(a: string, b: string): boolean {
  const [first, second] = [valuesIn(a), valuesIn(b)];
  return !first.isSubsetOf(second) && !second.isSubsetOf(first);
}

function contradict(a: Point, b: Point): boolean {
  if (a.excluded !== b.excluded && sameThing(a.text) === sameThing(b.text)) return true;
  if (a.topic !== b.topic) return false;
  if (a.topic === "accounts") return a.excluded !== b.excluded;
  if (a.excluded || b.excluded) return false;
  const twoTotals = a.topic === "budget" && [a, b].every(({ quote }) => MONEY.test(quote) && !PART_OF_PRICE.test(quote));
  if (!SINGLE_VALUE.has(a.topic) && !twoTotals) return false;
  // The points are compared too: the quote "8 pages, not 5" also holds the old number.
  return differ(a.quote, b.quote) || differ(a.text, b.text);
}

/** True when `newer` says that it replaces `older`: "make it 8 pages, not 5". Words that come after the correction are not old. */
function replaces(message: string, correction: Correction | null, newer: Point, older: Point): boolean {
  if (!correction || newer.topic !== older.topic || older.labelledByUser || !valuesIn(newer.text).isSubsetOf(correction.kept)) return false;
  const old = valuesIn(older.text).difference(correction.kept);
  return old.size > 0 && old.isSubsetOf(correction.replaced) && findQuotes(message, older.quote).every(({ start }) => start < correction.span.end);
}

/** The points that cannot be true together with this one. */
export function rivalsOf(review: Review, id: string): string[] {
  const all = [...review.confirmed, ...review.unclear];
  const point = all.find((other) => other.id === id);
  return point ? all.filter((other) => other !== point && contradict(point, other)).map((other) => other.id) : [];
}

/** Runs the rules on each point, applies the user's labels, then takes out contradictions and points the second AI doubts. */
function sortPoints(message: string, extraction: Extraction | null, labels: Choices["labels"]) {
  const confirmed: Point[] = [];
  const unclear: UnclearPoint[] = [];
  const doubts = new Map<Point, UnclearReason>();
  const corrections = new Map<Point, Correction | null>();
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
      text: withoutReplaced(raw.text),
      quote: message.slice(verdict.span.start, verdict.span.end),
      span: verdict.span,
      excluded: verdict.status === "excluded" || (verdict.status === "unclear" && raw.stance === "excluded"),
      labelledByUser: label !== undefined,
    };
    corrections.set(point, correctionAt(message, point.span));
    const doubt = raw.check ? REASON_OF_CHECK[raw.check] : "unchecked";
    if (doubt && !label) doubts.set(point, doubt);
    if (label === "confirmed" || (label === undefined && verdict.status !== "unclear")) confirmed.push(point);
    else unclear.push({ ...point, reason: label === "unclear" || verdict.status !== "unclear" ? "user" : verdict.reason });
  });

  // Doubtful points still count here, so a contradiction is never settled by the AI dropping one side.
  // A point the user confirmed stays. That is how the user settles a contradiction.
  const others = [...confirmed, ...unclear.filter((point) => !point.labelledByUser)];
  const conflicting = confirmed.filter(
    (point) => !point.labelledByUser && others.some((other) => other !== point && contradict(point, other) && !replaces(message, corrections.get(point)!, point, other)),
  );
  const isOld = (point: Point) => confirmed.some((other) => replaces(message, corrections.get(other)!, other, point));
  const doubtful = confirmed.filter((point) => doubts.has(point) && !conflicting.includes(point));
  return {
    confirmed: confirmed.filter((point) => !conflicting.includes(point) && !doubts.has(point)),
    unclear: [
      ...unclear,
      ...doubtful.map((point) => ({ ...point, reason: doubts.get(point)! })),
      ...conflicting.map((point) => ({ ...point, reason: isOld(point) ? ("changed" as const) : ("conflict" as const) })),
    ],
    droppedCount,
  };
}

/** The client's words on one line. A long quote is cut, so that the question stays short. */
function wordsOf({ quote }: Point): string {
  const line = quote.replace(/\s+/g, " ");
  return line.length > 160 ? `${line.slice(0, 160).replace(/\s+\S*$/, "")}\u2026` : line;
}

/** Puts the client's unclear words into the question, so they know what we are asking about. */
function askAbout(decision: Decision, points: UnclearPoint[]): Decision {
  const said = points
    .filter((point) => point.topic === decision.id && point.reason !== "user" && point.reason !== "not-agreed")
    // Vague words have their own questions, except words about time.
    .filter((point) => point.reason !== "vague" || decision.id === "deadline")
    .filter((point) => isAbout(decision, point.quote))
    .sort((a, b) => a.span.start - b.span.start);
  if (said.length === 0) return decision;
  const words = [...new Set(said.map(wordsOf))].slice(0, 3);
  const different = words.length > 1 && SINGLE_VALUE.has(decision.id) && said.some((a) => said.some((b) => contradict(a, b)));
  return { ...decision, said: words, question: `You wrote ${quoted(words)}. ${different ? "Which one is right?" : decision.question}` };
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
  const { confirmed, unclear: allUnclear, droppedCount } = sortPoints(message, extraction, choices.labels);
  // The user's own answer settles the points it is about. Taking the answer away brings them back.
  const unclear = allUnclear.filter((point) => !DECISIONS.some((decision) => decision.id === point.topic && choices.answers[decision.id] && isAbout(decision, point.quote)));
  const vagueWords = findVagueWords(message).filter((word) => !choices.clearWords.includes(word.word));

  const checklist = DECISIONS.filter((decision) => decision.types.includes(type));
  const confirmedAbout = (id: DecisionId) => confirmed.filter((point) => point.topic === id);
  const open = checklist
    .filter((decision) => !choices.answers[decision.id])
    .map((decision) => stillOpen(decision, confirmedAbout(decision.id)))
    .filter((decision) => decision !== null)
    .map((decision) => askAbout(decision, unclear));
  const covered = (point: UnclearPoint) => open.some((decision) => decision.id === point.topic && isAbout(decision, point.quote));

  const mentions: Mention[] = [];
  const missing: Decision[] = [];
  for (const decision of open) {
    if (unclear.some((point) => point.topic === decision.id && covered(point))) continue;
    // With a confirmed point, the message has been read already and this is the part it leaves open.
    const match = confirmedAbout(decision.id).length > 0 ? null : decision.hint.exec(message);
    if (!match) {
      missing.push(decision);
      continue;
    }
    const span = sentenceAround(message, { start: match.index, end: match.index + match[0].length });
    mentions.push({ decision, span, quote: message.slice(span.start, span.end) });
  }

  // Unclear points that no checklist question covers. Vague ones are left to the questions about words.
  // Points that are not part of the project are not asked: they can be a joke or an order to the AI.
  // Nor is an old value, or the other side of a contradiction, when the right one is confirmed.
  const replaced = (point: UnclearPoint) =>
    confirmed.some((other) => (point.reason === "changed" ? other.topic === point.topic && SINGLE_VALUE.has(other.topic) : point.reason === "conflict" && contradict(point, other)));
  const loose = unclear.filter((point) => !replaced(point) && point.reason !== "vague" && point.reason !== "not-agreed" && !covered(point));
  const questions: Question[] = [
    ...open.map(({ id, effect, question }) => ({ id, effect, text: question })),
    ...loose.map((point) => ({
      id: point.id,
      effect: point.topic === "budget" || point.topic === "content" ? ("price" as const) : ("scope" as const),
      text: `You wrote "${wordsOf(point)}". ${point.topic === "content" ? "Will you send it later, or should I prepare it?" : "Can you tell me more about this?"}`,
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
    loose,
    progress: { settled: checklist.length - open.length, total: checklist.length },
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
