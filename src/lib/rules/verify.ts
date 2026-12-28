import type { ExtractedPoint, Stance } from "@/lib/contract";
import { findQuote, type Span } from "./text";
import { findVagueWords } from "./vague";

export type UnclearReason = "vague" | "negative" | "not-sure" | "unproven-detail" | "conflict";

export type Verdict =
  | { status: "confirmed" | "excluded"; span: Span }
  | { status: "unclear"; span: Span; reason: UnclearReason }
  /** The quote is not in the message, so there is nothing of the client's to show. */
  | { status: "dropped" };

const NUMBER_WORDS = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
];
const CALENDAR =
  /^(?:mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?|january|february|march|april|may|june|july|august|september|october|november|december|today|tomorrow|tonight)$/;
const TIME_UNIT = /^(hour|day|week|month|year)s?$/;

/** The numbers and calendar words in a text, written one way: "Five" and "5" are both "5". */
export function valuesIn(text: string): Set<string> {
  const values = new Set<string>();
  for (const [number] of text.matchAll(/\d[\d,]*(?:\.\d+)?/g)) values.add(number.replace(/,/g, ""));
  for (const [word] of text.toLowerCase().matchAll(/\p{L}+/gu)) {
    const number = NUMBER_WORDS.indexOf(word);
    if (number !== -1) values.add(String(number));
    else if (CALENDAR.test(word)) values.add(word);
  }
  return values;
}

/** Everything in a point that must be proven: numbers, dates, time units, currencies and names. */
function detailsIn(text: string): Set<string> {
  const details = valuesIn(text);
  for (const [symbol] of text.matchAll(/[$€£₹%]/g)) details.add(symbol);
  for (const [word] of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    const unit = TIME_UNIT.exec(word.toLowerCase());
    if (unit) details.add(unit[1]!);
    // The AI is told to use capital letters only in names, so a capital marks a name.
    else if (/\p{Lu}/u.test(word) && !NUMBER_WORDS.includes(word.toLowerCase())) details.add(word.toLowerCase());
  }
  return details;
}

function hasUnprovenDetail(text: string, quote: string): boolean {
  const proven = detailsIn(quote);
  for (const [word] of quote.toLowerCase().matchAll(/[\p{L}\p{N}]+/gu)) proven.add(word);
  return [...detailsIn(text)].some((detail) => !proven.has(detail));
}

const NEGATIVE = /\b(?:no|not|without|never|none|exclud(?:e|es|ed|ing)|except|skip|leave out|avoid)\b|n['’]t\b/i;

/**
 * Decides what a quote with "no", "not" or "without" means.
 * `stance` is the AI's reading of the point. It is a suggestion, and the quote is the proof.
 */
export function settleNegation(stance: Stance, quote: string): "included" | "excluded" | UnclearReason {
  const negative = NEGATIVE.test(quote);
  if (stance === "unknown") return "not-sure";
  if (!negative) return stance === "included" ? "included" : "negative";
  // TODO(human): decide when a negative quote is proof enough. Until then every one of them is Unclear.
  return "negative";
}

/** The rules a point must pass to be Confirmed. The AI has no say in the result. */
export function checkPoint(message: string, point: ExtractedPoint): Verdict {
  const span = findQuote(message, point.quote);
  if (!span) return { status: "dropped" };

  // Judge the client's own characters, not the AI's copy of them.
  const quote = message.slice(span.start, span.end);
  if (hasUnprovenDetail(point.text, quote)) return { status: "unclear", span, reason: "unproven-detail" };
  if (findVagueWords(point.text).length > 0) return { status: "unclear", span, reason: "vague" };

  const settled = settleNegation(point.stance, quote);
  if (settled === "included") return { status: "confirmed", span };
  if (settled === "excluded") return { status: "excluded", span };
  return { status: "unclear", span, reason: settled };
}
