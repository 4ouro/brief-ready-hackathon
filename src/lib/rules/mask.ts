// Starts only at the start of a word, so a very long word is read once and not again from each letter.
const EMAIL = /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
// Groups of digits joined by one space, dot, dash or bracket pair. The joint is required: when it was optional,
// a long number followed by a letter could be split in so many ways that it froze the page.
const DIGIT_GROUPS = /(?<![\p{L}\p{N}$€£₹]|\d[.,])\+?\(?\d+(?:(?:\)[ .-]?\(?|[ .-]\(?|\()\d+)*\)?(?![\p{L}\p{N}])/gu;
const DATE = /^(?:\d{4}[-.]\d{1,2}[-.]\d{1,2}|\d{1,2}[-.]\d{1,2}[-.]\d{4})/;
const PHONE_WORD_BEFORE = /\b(?:call|phone|tel|telephone|mobile|mob|cell|whats ?app|text me|contact|number)\b[^\d\n]{0,20}$/i;

// A mask counts as the number it replaced. Its own word "phone" must not make the next number look like one.
const MASK = /(?:phone|card|email) removed\]/g;
const AMOUNT_WORD_BEFORE = /\b(?:sizes?|dimensions|years?|budget|price|cost)\b[^\d\n]{0,20}$/i;

export const EMAIL_MASK = "[email removed]";
export const PHONE_MASK = "[phone removed]";
export const CARD_MASK = "[card removed]";

// Card numbers as people write them, also with a security code or a date after them.
const CARD_GROUPS = /(?<!\d)(?:(?:\d{4}[ -]{0,2}){3}\d{4}|\d{4}[ -]{0,2}\d{6}[ -]{0,2}\d{5})(?!\d)/g;

/** The check that every payment card number passes (Luhn). */
function isCard(candidate: string): boolean {
  const digits = candidate.replace(/\D/g, "");
  if (digits.length < 13 || digits.length > 19) return false;
  const sum = [...digits].reverse().reduce((total, digit, index) => {
    const value = Number(digit) * (index % 2 === 0 ? 1 : 2);
    return total + (value > 9 ? value - 9 : value);
  }, 0);
  return sum % 10 === 0;
}

function isPhone(candidate: string, before: string): boolean {
  if (DATE.test(candidate)) return false;
  const digits = candidate.replace(/\D/g, "").length;
  if (digits > 15) return false;
  if (candidate.startsWith("+")) return digits >= 7;
  if (AMOUNT_WORD_BEFORE.test(before) && !PHONE_WORD_BEFORE.test(before)) return false;
  // Without a plus or a word such as "call", a short number is more likely a price or an amount.
  return digits >= 9 || (digits >= 6 && PHONE_WORD_BEFORE.test(before));
}

export const PASSWORD_MASK = "[password hidden]";
/**
 * "password: abc1", "pwd = abc!", "password is abc1", or one word alone at the end of the line.
 * Ordinary words stay, so "Forgot password: users get an email" is not damaged.
 */
const PASSWORD =
  /(\b(?:pass(?=[ \t]*[:=])|passwords?|passcode|pwd|api[ _-]?key|secret[ _-]?key)[ \t]*)(?:(?:[:=]|is(?:[ \t]|:))[ \t]*(?!\[)(?:(?=\S*[a-z])(?=\S*(?:[\d@#$%^&*_]|!\S))\S+|\d{4,}\S*)|(?<!\b(?:pass|key)[ \t]*)[:=][ \t]*(?!\[|(?:optional|required|protected|reset|yes|no|none)\b)\S+(?=[ \t]*(?:\n|$)))/gi;
const API_KEY = /\bsk-[\w-]{10,}/g;
/** Characters a person cannot see but an AI can read, or that show text in a false order. */
const HIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069\u{e0000}-\u{e007f}]/gu;

/**
 * Replaces email addresses, phone numbers, card numbers and passwords, and removes hidden characters.
 * Runs in the browser before anything is sent or saved, and again on the server.
 * It finds the usual ways to write them, not every way. Names and street addresses are not found.
 */
export function maskPrivate(text: string): string {
  return text
    .replace(HIDDEN, "")
    .replace(PASSWORD, `$1: ${PASSWORD_MASK}`)
    .replace(API_KEY, PASSWORD_MASK)
    .replace(EMAIL, EMAIL_MASK)
    .replace(CARD_GROUPS, (candidate) => (isCard(candidate) ? CARD_MASK : candidate))
    .replace(DIGIT_GROUPS, (candidate, at: number, whole: string) =>
      isCard(candidate) ? CARD_MASK : isPhone(candidate, whole.slice(Math.max(0, at - 40), at).replace(MASK, "0")) ? PHONE_MASK : candidate,
    );
}
