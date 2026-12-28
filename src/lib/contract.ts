import { z } from "zod";
import { DECISION_IDS, PROJECT_TYPES } from "@/lib/rules/decisions";

/** The shapes that cross between the browser, the server and the AI. Change them here and nowhere else. */

export const MAX_MESSAGE_LENGTH = 8_000;
export const MIN_MESSAGE_LENGTH = 10;

export const ReviewRequestSchema = z.object({
  message: z.string().trim().min(MIN_MESSAGE_LENGTH).max(MAX_MESSAGE_LENGTH),
});

export const TOPICS = [...DECISION_IDS, "deliverable", "feature", "constraint", "budget", "background"] as const;
export type Topic = (typeof TOPICS)[number];

export const STANCES = ["included", "excluded", "unknown"] as const;
export type Stance = (typeof STANCES)[number];

/**
 * What the AI sends back. Anthropic enforces the names and types, but not lengths or counts,
 * so those are checked here when the answer arrives. An empty quote is allowed: the rules drop that one point.
 */
export const ExtractionSchema = z.object({
  isProjectRequest: z.boolean(),
  projectType: z.enum(PROJECT_TYPES),
  points: z
    .array(
      z.object({
        topic: z.enum(TOPICS),
        stance: z.enum(STANCES),
        text: z.string().trim().min(1).max(300),
        quote: z.string().trim().max(600),
      }),
    )
    .max(80),
});
export type Extraction = z.infer<typeof ExtractionSchema>;
export type ExtractedPoint = Extraction["points"][number];

export const ERROR_CODES = [
  "bad_request", "not_allowed", "too_large", "rate_limited", "daily_limit", "ai_off", "ai_failed", "ai_timeout",
  "save_off", "save_failed", "not_found",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** Carries the secret of a saved project. Never put the secret in the address: servers write addresses to their logs. */
export const PROJECT_SECRET_HEADER = "x-project-secret";

export const ReviewSuccessSchema = z.object({ requestId: z.string(), extraction: ExtractionSchema });
export const ReviewErrorSchema = z.object({
  requestId: z.string(),
  // A newer server may send a code this page does not know. The message is still worth showing.
  error: z.object({ code: z.string(), message: z.string() }),
});
