/** A stretch of the message, as start and end positions for `message.slice(start, end)`. */
export type Span = { start: number; end: number };

const WORD_CHAR = /[\p{L}\p{N}]/u;
const QUOTE_MARK = /["'`\u2018\u2019\u201a\u201b\u201c\u201d\u201e\u201f\u00ab\u00bb\u2032\u2033]/;
const INVISIBLE = /[\u200b-\u200d\u2060\ufeff]/;

/**
 * Makes every run of spaces one space and every quotation mark the same mark.
 * `positions[i]` is where character `i` of the result came from, so a match can be shown in the original text.
 */
function normalise(text: string): { text: string; positions: number[] } {
  let result = "";
  const positions: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (INVISIBLE.test(char)) continue;
    const next = /\s/.test(char) ? " " : QUOTE_MARK.test(char) ? "'" : char;
    if (next === " " && result.endsWith(" ")) continue;
    result += next;
    positions.push(i);
  }
  return { text: result, positions };
}

/**
 * Finds every place in the message with the client's words. Only spacing and quotation marks may differ.
 * The match must start and end at whole words, so "app" is not found inside "happy".
 */
export function findQuotes(message: string, quote: string): Span[] {
  const haystack = normalise(message);
  // The AI sometimes wraps the quote in quotation marks of its own.
  const needle = normalise(quote).text.replace(/^[' ]+|[' ]+$/g, "");
  const spans: Span[] = [];
  if (!WORD_CHAR.test(needle)) return spans;

  for (let at = haystack.text.indexOf(needle); at !== -1; at = haystack.text.indexOf(needle, at + 1)) {
    const end = at + needle.length;
    const cutsFirstWord = WORD_CHAR.test(needle[0]!) && WORD_CHAR.test(haystack.text[at - 1] ?? "");
    const cutsLastWord = WORD_CHAR.test(needle.at(-1)!) && WORD_CHAR.test(haystack.text[end] ?? "");
    if (!cutsFirstWord && !cutsLastWord) {
      spans.push({ start: haystack.positions[at]!, end: haystack.positions[end - 1]! + 1 });
    }
  }
  return spans;
}

const LONGEST_SENTENCE = 200;

/** The sentence around a match, or only the match when the sentence is very long. */
export function sentenceAround(message: string, match: Span): Span {
  const before = message.slice(0, match.start);
  const lastBreak = Math.max(...[...before.matchAll(/[.!?]\s+|\n+/g)].map((m) => m.index + m[0].length), 0);
  const nextBreak = message.slice(match.end).search(/[.!?](?=\s|$)|\n/);
  const start = lastBreak + message.slice(lastBreak).search(/\S/);
  const end = nextBreak === -1 ? message.trimEnd().length : match.end + nextBreak;
  return end - start > LONGEST_SENTENCE ? match : { start, end };
}
