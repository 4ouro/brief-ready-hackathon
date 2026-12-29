import { MAX_MESSAGE_LENGTH, MIN_MESSAGE_LENGTH, ReviewRequestSchema } from "@/lib/contract";
import { acceptAiCall, refuseAiFailure } from "@/server/ai-call";
import { extractPoints } from "@/server/extract";
import { NO_STORE, refuser } from "@/server/http";
import { takeReview } from "@/server/limit";
import { log } from "@/server/log";

export const runtime = "nodejs";

/** Amplify stops a request after 60 seconds. This leaves room to send a proper answer. */
const DEADLINE_MS = 50_000;

export async function POST(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  const refuse = refuser("review_refused", requestId);
  const accepted = await acceptAiCall(request, refuse, {
    schema: ReviewRequestSchema,
    take: takeReview,
    wrongShape: `Send a message of ${MIN_MESSAGE_LENGTH} to ${MAX_MESSAGE_LENGTH} characters.`,
  });
  if (accepted instanceof Response) return accepted;

  const { input: { message }, apiKey } = accepted;
  const startedAt = Date.now();
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(DEADLINE_MS)]);
  try {
    const extraction = await extractPoints(message, apiKey, requestId, signal);
    log("info", "review_done", { requestId, chars: message.length, points: extraction.points.length, ms: Date.now() - startedAt });
    return Response.json({ requestId, extraction }, { headers: NO_STORE });
  } catch (error) {
    return refuseAiFailure(error, signal, refuse, "The AI could not read this message.");
  }
}
