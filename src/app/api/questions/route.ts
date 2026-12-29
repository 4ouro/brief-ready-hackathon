import { RewordRequestSchema } from "@/lib/contract";
import { acceptAiCall, refuseAiFailure } from "@/server/ai-call";
import { rewordQuestions } from "@/server/extract";
import { NO_STORE, refuser } from "@/server/http";
import { takeRewording } from "@/server/limit";

export const runtime = "nodejs";

const DEADLINE_MS = 15_000;

/** Fits the wording of the questions to the project. The browser keeps the old words for every question that is not in the answer. */
export async function POST(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  const refuse = refuser("reword_refused", requestId);
  const accepted = await acceptAiCall(request, refuse, {
    schema: RewordRequestSchema,
    take: takeRewording,
    wrongShape: "Send the message and 1 to 40 questions.",
  });
  if (accepted instanceof Response) return accepted;

  const { input: { message, questions }, apiKey } = accepted;
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(DEADLINE_MS)]);
  try {
    return Response.json({ requestId, questions: await rewordQuestions(message, questions, apiKey, requestId, signal) }, { headers: NO_STORE });
  } catch (error) {
    return refuseAiFailure(error, signal, refuse, "The AI could not reword the questions.");
  }
}
