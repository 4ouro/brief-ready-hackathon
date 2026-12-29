import { z } from "zod";
import { PROJECT_SECRET_HEADER, ReviewErrorSchema, ReviewSuccessSchema, RewordSuccessSchema, type Extraction } from "@/lib/contract";
import { SavedProjectSchema, type Draft } from "@/lib/draft";
import type { Question } from "@/lib/rules/review";

export type Answer<T> = { data: T; problem: null } | { data: null; problem: string; code?: string };

type Call = { method: "GET" | "POST" | "DELETE"; body?: unknown; secret?: string; timeoutMs: number; late: string; cancel?: AbortSignal };

/** Talks to our server. Every failure becomes a reason to show. Throws only when the user cancels. */
async function callApi<T>(path: string, schema: z.ZodType<T>, { method, body, secret, timeoutMs, late, cancel }: Call): Promise<Answer<T>> {
  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetch(path, {
      method,
      headers: { ...(body !== undefined && { "Content-Type": "application/json" }), ...(secret && { [PROJECT_SECRET_HEADER]: secret }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: cancel ? AbortSignal.any([cancel, timeout]) : timeout,
    });
    const answer: unknown = response.status === 204 ? null : await response.json().catch((error: unknown) => {
      // A host error page is not JSON. The checks below then say so. Anything else is a broken connection.
      if (error instanceof SyntaxError) return undefined;
      throw error;
    });
    if (response.ok) {
      const result = schema.safeParse(answer);
      if (result.success) return { data: result.data, problem: null };
    }
    const failure = ReviewErrorSchema.safeParse(answer);
    if (failure.success) return { data: null, problem: failure.data.error.message, code: failure.data.error.code };
    console.error(`Unexpected answer from ${path}`, response.status);
    return { data: null, problem: "The server sent an answer this page cannot read. Reload the page and try again." };
  } catch (error) {
    if (cancel?.aborted) throw error;
    console.error(`Request to ${path} failed`, error instanceof Error ? error.name : "");
    return { data: null, problem: timeout.aborted ? late : "The server could not be reached. Check your internet connection." };
  }
}

/** Asks for the AI's points. Waits a little longer than the server's own limit, so its clear answer arrives first. */
export async function requestReview(message: string, cancel: AbortSignal): Promise<Answer<Extraction>> {
  const answer = await callApi("/api/review", ReviewSuccessSchema, { method: "POST", body: { message }, timeoutMs: 55_000, late: "The AI took too long to answer.", cancel });
  return answer.data ? { data: answer.data.extraction, problem: null } : answer;
}

export const requestWording = (message: string, questions: Question[]) =>
  callApi("/api/questions", RewordSuccessSchema, {
    method: "POST",
    body: { message, questions: questions.slice(0, 40).map(({ id, text }) => ({ id, text })) },
    timeoutMs: 20_000,
    late: "The AI took too long to answer.",
  });

const STORAGE = { timeoutMs: 20_000, late: "The server took too long to answer. Try again in a minute." };

export const saveProject = (draft: Draft) =>
  callApi("/api/projects", z.object({ secret: z.string(), expiresAt: z.iso.datetime() }), { method: "POST", body: { draft }, ...STORAGE });
export const openProject = (secret: string) => callApi("/api/projects", SavedProjectSchema, { method: "GET", secret, ...STORAGE });
export const deleteProject = (secret: string) => callApi("/api/projects", z.null().transform(() => true), { method: "DELETE", secret, ...STORAGE });
