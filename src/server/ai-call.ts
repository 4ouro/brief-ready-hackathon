import "server-only";
import { APIConnectionTimeoutError, APIUserAbortError } from "@anthropic-ai/sdk";
import type { z } from "zod";
import { readConfig } from "@/server/config";
import { isJson, isOtherSite, parseJson, readBody, type Refuse } from "@/server/http";
import { addressOf, type LimitResult } from "@/server/limit";
import { log } from "@/server/log";

/** Room for the longest message, even when every character needs six bytes in JSON. */
const MAX_BODY_BYTES = 64 * 1024;

/** The checks every route that calls the AI makes first. Gives a refusal, or the checked input and the key. */
export async function acceptAiCall<T>(
  request: Request,
  refuse: Refuse,
  { schema, take, wrongShape }: { schema: z.ZodType<T>; take: (address: string) => LimitResult; wrongShape: string },
): Promise<Response | { input: T; apiKey: string }> {
  if (isOtherSite(request)) return refuse(403, "not_allowed", "The AI can only be used from the BriefReady page.");
  if (!isJson(request)) return refuse(415, "bad_request", "Send the message as JSON.");

  const body = await readBody(request, MAX_BODY_BYTES);
  if (body === null) return refuse(413, "too_large", `The message is too long. ${wrongShape}`);
  const parsed = schema.safeParse(parseJson(body));
  if (!parsed.success) return refuse(400, "bad_request", wrongShape);

  const config = readConfig();
  if (config.AI_MODE === "off") return refuse(503, "ai_off", "The AI is switched off on this site.");

  const limit = take(addressOf(request.headers));
  if (!limit.ok) {
    if (limit.reason === "daily_limit") log("warn", "daily_limit_reached", { forEveryone: limit.forEveryone });
    const message =
      limit.reason === "daily_limit"
        ? limit.forEveryone ? "The AI has reached its limit for today." : "You have used the AI as often as we allow for today."
        : `You have used the AI as often as we allow for now. Try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minutes.`;
    return refuse(429, limit.reason, message, { "Retry-After": String(limit.retryAfterSeconds) });
  }
  return { input: parsed.data, apiKey: config.ANTHROPIC_API_KEY };
}

/** The answer when the AI gave nothing usable. The cause was logged where the AI was called. */
export function refuseAiFailure(error: unknown, signal: AbortSignal, refuse: Refuse, message: string): Response {
  const cause = error instanceof Error ? error.cause : undefined;
  const timedOut = signal.aborted || cause instanceof APIConnectionTimeoutError || cause instanceof APIUserAbortError;
  return timedOut ? refuse(504, "ai_timeout", "The AI took too long to answer.") : refuse(502, "ai_failed", message);
}
