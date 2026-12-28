import "server-only";

/**
 * Writes one JSON line. Never pass the client's message or the AI's answer.
 * Lengths, counts and the request ID are enough to follow a problem.
 */
export function log(level: "info" | "warn" | "error", event: string, fields: Record<string, string | number | boolean | undefined>) {
  console[level](JSON.stringify({ level, event, time: new Date().toISOString(), ...fields }));
}
