import "server-only";
import type { ErrorCode } from "@/lib/contract";
import { log } from "@/server/log";

export const NO_STORE = { "Cache-Control": "no-store" };

/** Makes the function a route uses to say no. It logs the reason once. */
export const refuser = (event: string, requestId: string) =>
  (status: number, code: ErrorCode, message: string, extra?: Record<string, string>) => {
    log("warn", event, { requestId, status, code });
    return Response.json({ requestId, error: { code, message } }, { status, headers: { ...NO_STORE, ...extra } });
  };

export type Refuse = ReturnType<typeof refuser>;

/** Browsers always send this header, so another website cannot use our API through a visitor. */
export function isOtherSite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  return site !== null && site !== "same-origin";
}

export const isJson = (request: Request) => request.headers.get("content-type")?.startsWith("application/json") ?? false;

/**
 * Reads the body and stops as soon as it is too large. Returns null in that case.
 * A visitor who leaves halfway gives an empty body, which every route refuses.
 */
export async function readBody(request: Request, maxBytes: number): Promise<string | null> {
  if (!request.body) return "";
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  try {
    // Leaving the loop early also cancels the stream.
    for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.byteLength;
      if (size > maxBytes) return null;
      text += decoder.decode(chunk, { stream: true });
    }
  } catch (error) {
    log("warn", "body_unfinished", { bytes: size, error: error instanceof Error ? error.name : undefined });
    return "";
  }
  return text + decoder.decode();
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined; // Fails the shape check that follows, which answers with a clear message.
  }
}
