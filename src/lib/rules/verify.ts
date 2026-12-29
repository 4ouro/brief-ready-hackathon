import type { CHECKS, ExtractedPoint, Stance } from "@/lib/contract";
import { findQuotes, sentenceAround, type Span } from "./text";
import { findVagueWords } from "./vague";

export type UnclearReason =
  | "vague" | "negative" | "not-sure" | "unproven-detail" | "conflict" | "changed" | "not-agreed" | "unchecked";

/** Why the second AI's verdict keeps a point out of Confirmed. Null when it does not. */
export const REASON_OF_CHECK: Record<(typeof CHECKS)[number], UnclearReason | null> = {
  agreed: null, adds: "unproven-detail", open: "not-sure", changed: "changed", other: "not-agreed",
};

export type Verdict =
  | { status: "confirmed" | "excluded"; span: Span }
  | { status: "unclear"; span: Span; reason: UnclearReason }
  /** The quote is not in the message, so there is nothing of the client's to show. */
  | { status: "dropped" };

const NUMBER_WORDS = new Map(
  [
    "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
    "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty",
  ].map((word, number) => [word, String(number)]),
);
for (const [word, number] of Object.entries({ dozen: 12, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000 })) {
  NUMBER_WORDS.set(word, String(number));
}
const CALENDAR =
  /^(?:mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?|january|february|march|april|may|june|july|august|september|october|november|december|today|tomorrow|tonight)$/;
const TIME_UNIT = /^(hour|day|week|month|year)s?$/;

/** The numbers, calendar words and time units in a text, written one way: "Five" and "5" are both "5". */
export function valuesIn(text: string): Set<string> {
  const values = new Set<string>();
  // Only a comma before three digits is a thousands mark, so "1,5" does not become 15.
  for (const [number] of text.matchAll(/\d+(?:,\d+)*(?:\.\d+)?/g)) values.add(number.replace(/,(?=\d{3}(?!\d))/g, ""));
  for (const [word] of text.toLowerCase().matchAll(/\p{L}+/gu)) {
    const value = NUMBER_WORDS.get(word) ?? TIME_UNIT.exec(word)?.[1] ?? (CALENDAR.test(word) ? word : undefined);
    if (value) values.add(value);
  }
  return values;
}

/** Everything in a point that must be proven: values, currencies, names and web addresses. */
function detailsIn(text: string): Set<string> {
  const details = valuesIn(text);
  for (const [symbol] of text.matchAll(/[$€£₹%]/g)) details.add(symbol);
  for (const [address] of text.toLowerCase().matchAll(/[\w@-]+(?:\.[\w@-]+)*\.[a-z]{2,}/g)) details.add(address);
  for (const [word] of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    // The AI is told to use capital letters only in names, so a capital marks a name.
    if (/\p{Lu}/u.test(word) && valuesIn(word).size === 0) details.add(word.toLowerCase());
  }
  return details;
}

/**
 * True when a reworded question brings in a number, date, name, amount or web address that neither the message nor the question has.
 * Capital letters that only start a sentence are not names, and neither is "I".
 */
export function addsDetail(text: string, sources: string): boolean {
  const plain = text.replace(/(^|[.?!:]\s+|["'\u201c\u2018])(\p{Lu})|\bI\b/gu, (match) => match.toLowerCase());
  return hasUnprovenDetail(plain, sources);
}

function hasUnprovenDetail(text: string, quote: string): boolean {
  // "5-6 pages" does not prove "5 pages".
  const range = /(\d+)\s*(?:-|\u2013|to|or)\s*(\d+)/i.exec(quote);
  const values = valuesIn(text);
  if (range && values.has(range[1]!) !== values.has(range[2]!)) return true;
  const proven = detailsIn(quote);
  for (const [word] of quote.toLowerCase().matchAll(/[\p{L}\p{N}]+/gu)) proven.add(word);
  return [...detailsIn(text)].some((detail) => !proven.has(detail));
}

const NEGATIVE =
  /\b(?:no|not|cannot|without|never|none|neither|nor|exclud(?:e|es|ed|ing)|except|skip|scrap|leave out|avoid|instead of|rather than|forget about|(?:do|does|did|wo|ca|is|are|would|should|could)nt)\b|n['\u2018\u2019\u00b4\u02bc]t\b/i;
/** Polite or fixed phrases that hold a "no" or an "if" but do not refuse or limit anything. */
const HARMLESS =
  /\b(?:do not|don.?t) (?:forget|hesitate)\b|\b(?:not only|why not)\b|\bno (?:rush|hurry|problem|worries)\b|\b(?:if|whether) (?:you|anyone|someone) (?:can|could|would|are able to)\b/gi;
/** A limit, or something the client lacks. It has a "no" word but refuses nothing. */
const NOT_A_REFUSAL =
  /\b(?:no|not) (?:more|less|fewer|later|longer|earlier) than\b|\bnot (?:just|sure|certain|decided|have|know)\b|\b(?:have|has|got) (?:no|not)\b|\b(?:have|has)n['\u2018\u2019\u00b4\u02bc]?t\b|n['\u2018\u2019\u00b4\u02bc]?t (?:have|got|know|wait|decide)\b|\byet\b|\bno idea\b/i;
// "Show whether the driver is near" describes a feature. It is not doubt.
const UNSURE = /\b(?:maybe|perhaps|possibly|probably|might|if|unless|assuming|(?<!\b(?:shows?|sees?|checks?) )whether)\b/i;
/** Right after the quote: "a blog is not needed", "Shop: no", "Blog? No thanks", "a shop (not needed)". */
const REFUSED_AFTER =
  /^\s*(?:[:?-]\s*(?:no|nope|none|not)\b|,\s*no\s*(?:[.,;!\n]|$)|(?:is|are|will|should|would|can|must)(?: ?not|n.?t)\b|won.?t\b|\(?not (?:needed|required|necessary)\b|can be skipped\b)/i;
/** A condition on having it at all. "Send an email if someone fills in the form" is a feature, so not every "if" counts. */
const UNSURE_AFTER =
  /^\s*(?:too\b\s*)?,?\s*(?:(?:but )?only (?:if|when)\b|(?:if|unless|assuming) (?:the |our )?(?:budget|time|money|price|cost|funding|funds|possible|needed|we|it)\b|depending\b|(?:later|eventually|one day)(?: on)?\s*(?:[.,;!)\n]|$))/i;
/** The words between a comma and the quote when both are items of one list: "no blog, shop or forum". */
const ONLY_LIST_WORDS = /^\s*(?:(?:and|or|nor|a|an|the|any|no|also|such as)\s+)*$/i;
/** A short item of a list, so not a new wish such as "we need a shop". */
const LIST_ITEM = /^(?!.*\b(?:we|i|need|want|add|please|make|build)\b)\s*(?:\S+\s+){0,3}\S+\s*$/i;
const BULLET = /^\s*(?:[-*\u2022\u2013]|\d+[.)])\s/;

/** The part of the message that decides whether the quote is wanted, up to the quote. */
function leadIn(message: string, start: number): string {
  const lines = message.slice(Math.max(0, start - 2_000), start).split("\n");
  const line = lines.pop()!;
  // Under a heading such as "Not needed:" every item in the list means the opposite.
  const heading = BULLET.test(line) ? lines.findLast((other) => other.trim() !== "" && !BULLET.test(other)) : undefined;
  const lastClause = (text: string) => text.split(/(?<=[.;!?])\s|\bbut\b|\bso (?=(?:please|we|i|can|could)\b)/i).at(-1)!;
  const parts = lastClause(line.replace(/\b(?:e\.g|i\.e)\.,?/gi, "such as")).split(/[,:]/);
  let lead = parts.pop()!;
  for (let inList = ONLY_LIST_WORDS.test(lead); inList && parts.length > 0; ) {
    const part = parts.pop()!;
    inList = LIST_ITEM.test(part);
    lead = `${part},${lead}`;
  }
  const isHeading = heading !== undefined && (heading.trimEnd().endsWith(":") || heading.trim().split(/\s+/).length <= 6);
  return isHeading ? `${lastClause(heading.trimEnd())} ${lead}` : lead;
}

/** "8 pages, not 5": the client replaces one value with another. */
const REPLACES = /,?\s+(?:not|instead of|rather than)\s+/gi;

/** What a sentence keeps and what it replaces, or null when it does not clearly do that. */
function splitCorrection(sentence: string): { kept: string; replaced: string } | null {
  const [cut, second] = [...sentence.matchAll(REPLACES)];
  if (!cut || second) return null;
  const kept = sentence.slice(0, cut.index).split(/[,;:]\s/).at(-1)!;
  const replaced = sentence.slice(cut.index + cut[0].length).split(/[,;:)]/)[0]!;
  if (NEGATIVE.test(sentence.slice(0, cut.index)) || NEGATIVE.test(sentence.slice(cut.index + cut[0].length)) || UNSURE.test(sentence)) return null;
  // "7 or 8 pages, not 5" does not say which one is kept.
  if (/\bor\b|\d\s*[-\u2013]\s*\d/i.test(kept)) return null;
  const [now, before] = [valuesIn(kept), valuesIn(replaced)];
  if (now.isSubsetOf(before) || before.isSubsetOf(now)) return null;
  // Nothing new may stand after the "not": "8 pages, not 5 sections" is about something else, and so is "not more than 5".
  const known = new Set(kept.toLowerCase().match(/\p{L}+/gu));
  const sameThing = (replaced.toLowerCase().match(/\p{L}+/gu) ?? []).every((word) => known.has(word) || valuesIn(word).size > 0);
  return sameThing ? { kept, replaced } : null;
}

export type Correction = { kept: Set<string>; replaced: Set<string>; span: Span };

/** The correction in the sentence around a place in the message, if there is one. A question corrects nothing. */
export function correctionAt(message: string, place: Span): Correction | null {
  const span = sentenceAround(message, place);
  if (message[span.end] === "?") return null;
  const parts = splitCorrection(message.slice(span.start, span.end));
  return parts && { kept: valuesIn(parts.kept), replaced: valuesIn(parts.replaced), span };
}

/** "8 pages, not 5" as a point is "8 pages". Other texts stay as they are. */
export function withoutReplaced(text: string): string {
  const cut = splitCorrection(text) && [...text.matchAll(REPLACES)][0];
  return cut ? text.slice(0, cut.index) : text;
}

type Reading = "plain" | "refused" | "negative" | "not-sure";

/**
 * Reads the words around a quote, because a short quote can leave out the doubt. In "we don't need a shop"
 * the words "need a shop" are real, but they mean the opposite.
 */
function readAround(message: string, { start, end }: Span): Reading {
  const lead = leadIn(message, start).replace(HARMLESS, " ");
  const quote = message.slice(start, end);
  const after = message.slice(end, end + 60).replace(HARMLESS, " ");
  if (NEGATIVE.test(lead) || REFUSED_AFTER.test(after)) return NOT_A_REFUSAL.test(`${lead}${quote}`) ? "negative" : "refused";
  return UNSURE.test(lead) || /\b(?:maybe|perhaps|possibly|probably|might)\b/i.test(quote) || UNSURE_AFTER.test(after) ? "not-sure" : "plain";
}

/**
 * Decides what a quote with "no", "not" or "without" means.
 * `stance` is the AI's reading of the point. It is a suggestion, and the quote is the proof.
 */
export function settleNegation(stance: Stance, quote: string): "included" | "excluded" | UnclearReason {
  const negative = NEGATIVE.test(quote.replace(HARMLESS, " "));
  if (stance === "unknown") return "not-sure";
  if (!negative) return stance === "included" ? "included" : "negative";
  // The AI and the words must both say no. A limit such as "no more than 5 pages" is left to the user.
  return stance === "excluded" && !NOT_A_REFUSAL.test(quote) ? "excluded" : "negative";
}

/** The rules a point must pass before the second AI looks at it. No AI has a say in the result. */
export function checkPoint(message: string, point: ExtractedPoint): Verdict {
  // Twenty places are enough. A quote found more often is a word like "a", which proves nothing either way.
  const places = findQuotes(message, point.quote).slice(0, 20).map((span) => ({ span, reading: readAround(message, span) }));
  const refused = places.find(({ reading }) => reading === "refused");
  const plain = places.find(({ reading }) => reading === "plain");
  const place = (point.stance === "excluded" ? refused : plain) ?? places[0];
  if (!place) return { status: "dropped" };
  const { span } = place;

  // Judge the client's own characters, not the AI's copy of them.
  const quote = message.slice(span.start, span.end);
  if (hasUnprovenDetail(point.text, quote)) return { status: "unclear", span, reason: "unproven-detail" };
  if (findVagueWords(point.text).length > 0) return { status: "unclear", span, reason: "vague" };

  // The same words are wanted in one place and refused in another.
  if (refused && plain) return { status: "unclear", span, reason: "conflict" };
  if (refused) return point.stance === "excluded" ? { status: "excluded", span } : { status: "unclear", span, reason: "negative" };
  if (places.some(({ reading }) => reading === "not-sure")) return { status: "unclear", span, reason: "not-sure" };
  if (place.reading === "negative") return { status: "unclear", span, reason: "negative" };

  const correction = correctionAt(message, span);
  const values = valuesIn(withoutReplaced(point.text));
  // The old value is not something the client refuses. It is only no longer true.
  const old = values.difference(correction?.kept ?? values);
  if (correction && old.size > 0 && old.isSubsetOf(correction.replaced)) return { status: "unclear", span, reason: "changed" };
  const isNew = correction !== null && values.size > 0 && values.isSubsetOf(correction.kept);
  const settled = settleNegation(point.stance, isNew ? withoutReplaced(quote) : quote);
  if (settled === "included") return { status: "confirmed", span };
  if (settled === "excluded") return { status: "excluded", span };
  return { status: "unclear", span, reason: settled };
}
