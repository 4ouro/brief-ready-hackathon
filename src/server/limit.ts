import "server-only";

const WINDOW_MINUTES = 10;
const WINDOW_MS = WINDOW_MINUTES * 60_000;
export const MAX_PER_WINDOW = 10;
export const MAX_PER_DAY = 500;
/** Stops one visitor from using up the whole day for everyone. */
export const MAX_PER_ADDRESS_PER_DAY = 60;
/** Keeps memory bounded if someone sends requests from many addresses. */
const MAX_TRACKED = 10_000;

export type LimitResult = { ok: true } | { ok: false; reason: "rate_limited" | "daily_limit"; forEveryone?: boolean; retryAfterSeconds: number };

/** How long to wait, in words: "1 minute", "7 minutes", "5 hours". Rounded up, so nobody comes back too early. */
export function waitInWords(seconds: number): string {
  const minutes = Math.ceil(seconds / 60);
  const [count, unit] = minutes < 60 ? [minutes, "minute"] : [Math.ceil(minutes / 60), "hour"];
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

/**
 * Makes a counter for one kind of call. The counts live in this server process only (doc/decisions.md, 11).
 * Reading and adding happen without waiting in between, so two requests cannot both take the last place.
 */
function createLimiter(perWindow: number, perAddressPerDay: number, perDay: number) {
  const windows = new Map<string, { count: number; endsAt: number }>();
  let day = { date: "", count: 0, byAddress: new Map<string, number>() };

  return (address: string, now = Date.now()): LimitResult => {
    const date = new Date(now).toISOString().slice(0, 10);
    if (day.date !== date) day = { date, count: 0, byAddress: new Map() };
    const today = day.byAddress.get(address) ?? 0;
    if (day.count >= perDay || today >= perAddressPerDay) {
      return { ok: false, reason: "daily_limit", forEveryone: day.count >= perDay, retryAfterSeconds: Math.ceil((Date.parse(date) + 86_400_000 - now) / 1000) };
    }

    let window = windows.get(address);
    if (!window || window.endsAt <= now) {
      if (windows.size >= MAX_TRACKED) for (const [key, { endsAt }] of windows) if (endsAt <= now) windows.delete(key);
      // Still full of active addresses: forget the oldest one.
      if (windows.size >= MAX_TRACKED) windows.delete(windows.keys().next().value!);
      window = { count: 0, endsAt: now + WINDOW_MS };
      windows.delete(address);
      windows.set(address, window);
    }
    if (window.count >= perWindow) {
      return { ok: false, reason: "rate_limited", retryAfterSeconds: Math.ceil((window.endsAt - now) / 1000) };
    }
    window.count++;
    day.count++;
    day.byAddress.set(address, today + 1);
    return { ok: true };
  };
}

/** What a visitor over the limit of an AI call reads. */
export function aiLimitMessage({ reason, forEveryone, retryAfterSeconds }: Extract<LimitResult, { ok: false }>): string {
  const again = `Try again in ${waitInWords(retryAfterSeconds)}.`;
  if (forEveryone) return `The AI has reached its limit for today, for all visitors. ${again}`;
  const limit = reason === "daily_limit" ? `${MAX_PER_ADDRESS_PER_DAY} AI tries a day` : `${MAX_PER_WINDOW} AI tries in ${WINDOW_MINUTES} minutes`;
  return `You have reached the limit of ${limit}. Everyone on your internet connection shares it. ${again}`;
}

export const takeReview = createLimiter(MAX_PER_WINDOW, MAX_PER_ADDRESS_PER_DAY, MAX_PER_DAY);
export const takeRewording = createLimiter(MAX_PER_WINDOW, MAX_PER_ADDRESS_PER_DAY, MAX_PER_DAY);
/** Saving, opening and deleting a project share one count. */
export const takeProjectCall = createLimiter(30, 300, 2_000);

/**
 * The visitor's address. A visitor can write any value at the start of this header,
 * but the last entry is added by the proxy in front of us, so only that one is used.
 */
export function addressOf(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
}
