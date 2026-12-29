export const PROJECT_TYPES = ["website", "app", "website-and-app", "design", "other"] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

export const PROJECT_TYPE_LABEL: Record<ProjectType, string> = {
  website: "Website",
  app: "App",
  "website-and-app": "Website and app",
  design: "Design",
  other: "Something else",
};

export const DECISION_IDS = [
  "pages", "platforms", "formats", "content", "accounts", "deadline", "purpose", "done", "languages", "revisions",
] as const;
export type DecisionId = (typeof DECISION_IDS)[number];

/** What a question changes. Questions are asked in this order. */
export const EFFECTS = ["price", "deadline", "scope"] as const;
export type Effect = (typeof EFFECTS)[number];

export type Decision = {
  id: DecisionId;
  label: string;
  effect: Effect;
  question: string;
  types: readonly ProjectType[];
  /** Words that suggest the message talks about this. A hint for the user, never a confirmation. */
  hint: RegExp;
  /** What a freelancer often assumes without noticing. Shown as a warning, never written into the brief. */
  quietGuess?: string;
  /** The client's own unclear words about this. They stand in the question and in the brief. */
  said?: string[];
};

const SITES = ["website", "website-and-app"] as const;
const APPS = ["app", "website-and-app"] as const;
const BUILDS = ["website", "app", "website-and-app"] as const;

const AMOUNT = "(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)";
const DAY_OR_MONTH =
  "(?:mon|tues|wednes|thurs|fri|satur|sun)day|january|february|march|april|may|june|july|august|september|october|november|december";

/** The fixed checklist. The order here is the order inside each effect. */
export const DECISIONS: readonly Decision[] = [
  {
    id: "pages",
    label: "Pages",
    effect: "price",
    question: "Which pages do you need? For example: home, about, services and contact, or a different list.",
    types: SITES,
    hint: new RegExp(`\\b${AMOUNT}[ -]?(?:web ?)?pages?\\b|\\bpages?:|\\b(?:home|about|contact|services|landing|a web) ?page\\b`, "i"),
  },
  {
    id: "platforms",
    label: "Phones it runs on",
    effect: "price",
    question: "Should the app run on iPhone, Android or both?",
    types: APPS,
    hint: /\b(?:ios|iphones?|ipads?|android|app store|play store|cross[- ]platform|react native|flutter)\b/i,
  },
  {
    id: "formats",
    label: "Sizes and file types",
    effect: "price",
    question: "Which sizes and file types do you need? For example: a print PDF, PNG for social media, or the source file.",
    types: ["design"],
    hint: /\b(?:svg|png|jpe?g|pdf|psd|figma|source files?|print[- ]ready|\d+ ?[x×] ?\d+)\b/i,
  },
  {
    id: "content",
    label: "Who supplies text and images",
    effect: "price",
    question: "Who will supply the text and images: you, me, or a mix of both?",
    types: PROJECT_TYPES,
    hint: /\b(?:i|we)(?:['’]ll| will| can)? (?:already )?(?:have|provide|supply|send|share|write)\b[^.\n]{0,60}\b(?:content|text|copy|photos?|images?|pictures|logo)\b|\b(?:content|copy|text|images|photos) (?:is|are|will be) (?:ready|provided|supplied)\b/i,
    quietGuess: "The client sends all text and images",
  },
  {
    id: "accounts",
    label: "Visitor accounts",
    effect: "price",
    question: "Will visitors need to sign up and log in, or can everyone use it without an account?",
    types: BUILDS,
    hint: /\b(?:log ?in|(?<!\b(?:newsletter|e-?mail|mailing list|class|event|course) )sign ?up|register|registration|memberships?|members|(?:user|customer) accounts?)\b/i,
    quietGuess: "No accounts or login",
  },
  {
    id: "deadline",
    label: "Deadline",
    effect: "deadline",
    question: "When do you need this finished: by a fixed date, within a few weeks, or is the date flexible?",
    types: PROJECT_TYPES,
    hint: new RegExp(
      `\\b(?:deadline|due (?:by|on|date)|asap|as soon as possible|urgent(?:ly)?|${AMOUNT} (?:working |business )?(?:days?|weeks?|months?)|(?:by|before) (?:the end|next|${DAY_OR_MONTH}|\\d))\\b`,
      "i",
    ),
  },
  {
    id: "purpose",
    label: "Main purpose",
    effect: "scope",
    question: "What is the main thing a person should be able to do with it: buy, book, contact you, or something else?",
    types: PROJECT_TYPES,
    hint: /\b(?:so that|in order to|goal|purpose|aim is|to (?:get|attract|generate|sell|book|collect|showcase|promote))\b/i,
  },
  {
    id: "done",
    label: "How finished work is checked",
    effect: "scope",
    question: "How will we agree that the work is finished? For example: every page on the list works on phone and desktop.",
    types: PROJECT_TYPES,
    hint: /\b(?:lighthouse|page ?speed|acceptance|accepted when|must pass|sign[- ]?off|tested on|finished when|complete when)\b/i,
  },
  {
    id: "languages",
    label: "Languages",
    effect: "scope",
    question: "Which languages should it be in: only one, or more?",
    types: BUILDS,
    hint: /\b(?:bilingual|multilingual|languages?|translat(?:e|ed|ion|ions)|in (?:both )?(?:english|hindi|french|german|spanish|arabic))\b/i,
    quietGuess: "One language",
  },
  {
    id: "revisions",
    label: "Rounds of changes",
    effect: "scope",
    question: "How many rounds of changes do you expect after the first version: one, two or three?",
    types: PROJECT_TYPES,
    hint: /\b(?:revisions?|rounds? of (?:changes|feedback|edits)|unlimited (?:changes|edits))\b/i,
    quietGuess: "Two rounds of changes",
  },
];

const TEXT_WORD = /\b(?:texts?|copy|copywriting|wording|words|descriptions?|articles?)\b/i;
const IMAGE_WORD = /\b(?:images?|photos?|photographs?|pictures?|pics|illustrations?|graphics)\b/i;
const ALL_CONTENT = /\b(?:contents?|everything|all (?:the )?(?:materials?|assets))\b/i;
/** A number of pages, a list of them, or a site that is one page. */
const PAGE_COUNT = /\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|landing|single)\b|,|&|\band\b/i;
/** "No login" answers the question. "No German version" does not say which language is wanted. */
const SETTLED_BY_NO: readonly DecisionId[] = ["accounts", "deadline", "revisions"];

/**
 * What is still open about a decision after the client's confirmed words, or null when they settle it.
 * "I will send the photos" settles the photos, not the text, so only the text is asked.
 */
export function stillOpen(decision: Decision, confirmed: { text: string; excluded: boolean }[]): Decision | null {
  const wanted = confirmed.filter((point) => !point.excluded).map((point) => point.text);
  if (wanted.length === 0) return confirmed.length > 0 && SETTLED_BY_NO.includes(decision.id) ? null : decision;
  if (decision.id === "pages" && wanted.length === 1 && !PAGE_COUNT.test(wanted[0]!)) {
    return { ...decision, label: "The other pages", question: "Which other pages do you need, besides the one you mentioned?" };
  }
  if (decision.id === "content" && !wanted.some((text) => ALL_CONTENT.test(text))) {
    const [text, images] = [TEXT_WORD, IMAGE_WORD].map((word) => wanted.some((line) => word.test(line)));
    if (images && !text) {
      return { ...decision, label: "Who writes the text", question: "Who will write the text: you, or should I?", quietGuess: "The client writes the text" };
    }
    if (text && !images) {
      return { ...decision, label: "Who supplies the images", question: "Who will supply the photos and images: you, or should I?", quietGuess: "The client sends the images" };
    }
    if (!text && !images) return decision;
  }
  return null;
}

/** Whether the client's words are about this question. "No logo yet" says nothing about who writes the text. */
export function isAbout(decision: Decision, words: string): boolean {
  if (decision.id !== "content") return true;
  if (ALL_CONTENT.test(words)) return true;
  if (decision.label === "Who writes the text") return TEXT_WORD.test(words);
  if (decision.label === "Who supplies the images") return IMAGE_WORD.test(words);
  return TEXT_WORD.test(words) || IMAGE_WORD.test(words);
}

/** Used only when the AI has not told us the type. The user can change it. */
export function guessProjectType(message: string): ProjectType {
  const website = /\b(?:web ?sites?|web ?pages?|landing page|(?:online|web) ?(?:store|shop)|e-?commerce|wordpress|shopify)\b/i.test(message);
  const app = /\b(?:mobile apps?|ios|android|iphone|(?:an|the|my|our) app)\b/i.test(message);
  if (website && app) return "website-and-app";
  if (website) return "website";
  if (app) return "app";
  return /\b(?:logo|brochure|flyer|poster|banner|branding|business cards?|illustrations?|packaging)\b/i.test(message) ? "design" : "other";
}
