import { ReviewErrorSchema, ReviewSuccessSchema, type Extraction } from "@/lib/contract";

/** A little longer than the server's own limit, so its clear answer arrives first. */
const TIMEOUT_MS = 55_000;

export type ReviewAnswer = { extraction: Extraction; problem: null } | { extraction: null; problem: string };

/** Asks the server for the AI's points. Every failure becomes a reason to show. Throws only when the user cancels. */
export async function requestReview(message: string, cancel: AbortSignal): Promise<ReviewAnswer> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const response = await fetch("/api/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message }),
      signal: AbortSignal.any([cancel, timeout]),
    });
    const body: unknown = await response.json().catch((error: unknown) => {
      // A host error page is not JSON. The checks below then say so. Anything else is a broken connection.
      if (error instanceof SyntaxError) return undefined;
      throw error;
    });
    if (response.ok) {
      const result = ReviewSuccessSchema.safeParse(body);
      if (result.success) return { extraction: result.data.extraction, problem: null };
    }
    const failure = ReviewErrorSchema.safeParse(body);
    if (failure.success) return { extraction: null, problem: failure.data.error.message };
    console.error("Unexpected answer from /api/review", response.status);
    return { extraction: null, problem: "The server sent an answer this page cannot read. Reload the page and try again." };
  } catch (error) {
    if (cancel.aborted) throw error;
    console.error("Review request failed", error instanceof Error ? error.name : "");
    return {
      extraction: null,
      problem: timeout.aborted ? "The AI took too long to answer." : "The server could not be reached. Check your internet connection.",
    };
  }
}
