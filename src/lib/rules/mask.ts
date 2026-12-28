const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
// Groups of digits joined by at most one space, dot, dash or bracket pair.
const DIGIT_GROUPS = /(?<![\p{L}\p{N}$€£₹.,])\+?\(?\d+\)?(?:[ .-]?\(?\d+\)?)*(?![\p{L}\p{N}])/gu;
const DATE = /^(?:\d{4}[-.]\d{1,2}[-.]\d{1,2}|\d{1,2}[-.]\d{1,2}[-.]\d{4})/;
const PHONE_WORD_BEFORE = /\b(?:call|phone|tel|telephone|mobile|mob|cell|whats ?app|text me|contact|number)\b[^\d\n]{0,20}$/i;

export const EMAIL_MASK = "[email removed]";
export const PHONE_MASK = "[phone removed]";

function isPhone(candidate: string, before: string): boolean {
  if (DATE.test(candidate)) return false;
  const digits = candidate.replace(/\D/g, "").length;
  if (digits > 15) return false;
  if (candidate.startsWith("+")) return digits >= 7;
  // Without a plus or a word such as "call", a short number is more likely a price or an amount.
  return digits >= 9 || (digits >= 6 && PHONE_WORD_BEFORE.test(before));
}

/**
 * Replaces email addresses and phone numbers. Runs in the browser before anything is sent or saved,
 * and again on the server. Masking twice changes nothing. Names and addresses are not found.
 */
export function maskContacts(text: string): string {
  return text
    .replace(EMAIL, EMAIL_MASK)
    .replace(DIGIT_GROUPS, (candidate, at: number, whole: string) =>
      isPhone(candidate, whole.slice(Math.max(0, at - 40), at)) ? PHONE_MASK : candidate,
    );
}
