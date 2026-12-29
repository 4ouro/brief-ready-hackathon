import { APIConnectionTimeoutError, APIUserAbortError } from "@anthropic-ai/sdk";
import { MAX_MESSAGE_LENGTH, MIN_MESSAGE_LENGTH, ReviewRequestSchema } from "@/lib/contract";
import { readConfig } from "@/server/config";
import { extractPoints } from "@/server/extract";
import { isJson, isOtherSite, NO_STORE, parseJson, readBody, refuser } from "@/server/http";
import { addressOf, takeReview } from "@/server/limit";
import { log } from "@/server/log";

export const runtime = "nodejs";

/** The browser gives up after 55 seconds. This leaves room to send a proper answer. */
const DEADLINE_MS = 50_000;
/** Room for the longest message, even when every character needs six bytes in JSON. */
const MAX_BODY_BYTES = 64 * 1024;

export async function POST(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  const refuse = refuser("review_refused", requestId);

  if (isOtherSite(request)) return refuse(403, "not_allowed", "Reviews can only be started from the BriefReady page.");
  if (!isJson(request)) return refuse(415, "bad_request", "Send the message as JSON.");

  const body = await readBody(request, MAX_BODY_BYTES);
  if (body === null) return refuse(413, "too_large", `The message is too long. The limit is ${MAX_MESSAGE_LENGTH} characters.`);
  const parsed = ReviewRequestSchema.safeParse(parseJson(body));
  if (!parsed.success) {
    return refuse(400, "bad_request", `Send a message of ${MIN_MESSAGE_LENGTH} to ${MAX_MESSAGE_LENGTH} characters.`);
  }

  const config = readConfig();
  if (config.AI_MODE === "off") return refuse(503, "ai_off", "The AI is switched off on this site.");

  const limit = takeReview(addressOf(request.headers));
  if (!limit.ok) {
    if (limit.reason === "daily_limit") log("warn", "daily_limit_reached", { requestId, forEveryone: limit.forEveryone });
    const message =
      limit.reason === "daily_limit"
        ? limit.forEveryone ? "The AI has reached its limit for today." : "You have used all AI reviews for today."
        : `You have used all AI reviews for now. Try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minutes.`;
    return refuse(429, limit.reason, message, { "Retry-After": String(limit.retryAfterSeconds) });
  }

  const { message } = parsed.data;
  const startedAt = Date.now();
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(DEADLINE_MS)]);
  try {
    const extraction = await extractPoints(message, config.ANTHROPIC_API_KEY, requestId, signal);
    log("info", "review_done", { requestId, chars: message.length, points: extraction.points.length, ms: Date.now() - startedAt });
    return Response.json({ requestId, extraction }, { headers: NO_STORE });
  } catch (error) {
    // The cause was logged in extractPoints.
    const cause = error instanceof Error ? error.cause : undefined;
    const timedOut = signal.aborted || cause instanceof APIConnectionTimeoutError || cause instanceof APIUserAbortError;
    return timedOut
      ? refuse(504, "ai_timeout", "The AI took too long to answer.")
      : refuse(502, "ai_failed", "The AI could not read this message.");
  }
}
