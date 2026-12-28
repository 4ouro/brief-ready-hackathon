import type { Span } from "./text";

/** What kind of answer would make the word clear. It decides which question is asked. */
export type VagueKind = "look" | "quality" | "amount" | "time";

const WORDS: Record<VagueKind, string[]> = {
  look: [
    "modern", "simple", "clean", "polished", "professional", "minimalist", "minimal", "sleek", "elegant", "nice",
    "good looking", "beautiful", "attractive", "stunning", "eye-catching", "visually appealing", "visually polished",
    "engaging", "premium", "expensive", "cool", "unique", "trendy", "classy", "fancy", "basic",
  ],
  quality: [
    "user-friendly", "reader-friendly", "easy to use", "easy to navigate", "easy to manage", "intuitive", "seamless",
    "smooth", "reliable", "robust", "secure", "cohesive", "scalable", "high quality", "top quality", "fast", "quick",
    "complete", "flexible", "state of the art", "world class",
  ],
  amount: ["several", "a few", "some pages", "a couple of", "many", "multiple", "various", "and so on", "etc"],
  time: ["asap", "as soon as possible", "soon", "urgent", "urgently", "quickly"],
};

const KIND_OF = new Map<string, VagueKind>(
  (Object.keys(WORDS) as VagueKind[]).flatMap((kind) => WORDS[kind].map((word) => [plain(word), kind] as const)),
);

/** "User-Friendly" and "user friendly" are the same word here. */
function plain(word: string): string {
  return word.toLowerCase().replace(/[\s-]+/g, " ");
}

// Longest first, so "as soon as possible" wins over "soon".
const PATTERN = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${[...KIND_OF.keys()]
    .sort((a, b) => b.length - a.length)
    .map((word) => word.replaceAll(" ", "[\\s-]+"))
    .join("|")})(?![\\p{L}\\p{N}])`,
  "giu",
);

export type VagueWord = { word: string; kind: VagueKind; spans: Span[] };

/** Every vague word in the text, once each, with all the places it appears. */
export function findVagueWords(text: string): VagueWord[] {
  const found = new Map<string, VagueWord>();
  for (const match of text.matchAll(PATTERN)) {
    const word = plain(match[0]);
    const span = { start: match.index, end: match.index + match[0].length };
    const known = found.get(word);
    if (known) known.spans.push(span);
    else found.set(word, { word, kind: KIND_OF.get(word)!, spans: [span] });
  }
  return [...found.values()];
}
