import { z } from "zod";
import { DECISION_IDS, PROJECT_TYPES } from "@/lib/rules/decisions";
import { maskPrivate } from "@/lib/rules/mask";

/** The shapes that cross between the browser, the server and the AI. Change them here and nowhere else. */

export const MAX_MESSAGE_LENGTH = 8_000;
export const MIN_MESSAGE_LENGTH = 10;

/** Masking can make a message longer, so an unmasked or saved one gets more room. */
export const MAX_RAW_LENGTH = MAX_MESSAGE_LENGTH * 3;

/** More than the AI can write in one answer, so a long message never loses its whole answer to this limit. */
export const MAX_POINTS = 200;
export const MAX_QUOTE_LENGTH = 600;

/** The browser has already masked the message. It is repeated for callers that did not, before the length is checked. */
export const ReviewRequestSchema = z.object({
  message: z.string().max(MAX_RAW_LENGTH).transform(maskPrivate).pipe(z.string().trim().min(MIN_MESSAGE_LENGTH).max(MAX_MESSAGE_LENGTH)),
});

export const TOPICS = [...DECISION_IDS, "deliverable", "feature", "constraint", "budget", "background"] as const;
export type Topic = (typeof TOPICS)[number];

export const STANCES = ["included", "excluded", "unknown"] as const;
export type Stance = (typeof STANCES)[number];

/**
 * What the second AI says about one point. Only "agreed" lets a point be confirmed.
 * adds: the point says more than the client's words. open: unsure, conditional or for later.
 * changed: the client took it back. other: not about this project, a joke, or an order to the AI.
 */
export const CHECKS = ["agreed", "adds", "open", "changed", "other"] as const;

/**
 * What the first AI sends back. The AI service enforces the names and types, but not lengths or counts,
 * so those are checked here when the answer arrives. An empty quote is allowed: the rules drop that one point.
 */
export const AiAnswerSchema = z.object({
  isProjectRequest: z.boolean(),
  projectType: z.enum(PROJECT_TYPES),
  points: z
    .array(
      z.object({
        topic: z.enum(TOPICS),
        stance: z.enum(STANCES),
        text: z.string().trim().min(1).max(300),
        quote: z.string().trim().max(MAX_QUOTE_LENGTH),
      }),
    )
    .max(MAX_POINTS),
});

/** The second AI's answer: one verdict for each numbered point. */
export const AiCheckSchema = z.object({
  verdicts: z.array(z.object({ point: z.number().int(), verdict: z.enum(CHECKS) })).max(MAX_POINTS),
});

/**
 * What the server sends to the browser. `check` is missing when the second AI did not judge the point.
 * It is not part of AiAnswerSchema, so the first AI cannot approve its own work.
 */
export const ExtractionSchema = AiAnswerSchema.extend({
  points: z.array(AiAnswerSchema.shape.points.element.extend({ check: z.enum(CHECKS).optional() })).max(MAX_POINTS),
});
export type Extraction = z.infer<typeof ExtractionSchema>;
export type ExtractedPoint = Extraction["points"][number];

export const ERROR_CODES = [
  "bad_request", "not_allowed", "too_large", "rate_limited", "daily_limit", "ai_off", "ai_failed", "ai_timeout",
  "save_off", "save_failed", "not_found",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

const WORDING = z.object({ id: z.string().max(60), text: z.string().trim().min(1).max(1_000) });

/** Asks for the same questions in words that fit the project. */
export const RewordRequestSchema = z.object({
  message: ReviewRequestSchema.shape.message,
  questions: z.array(WORDING.extend({ text: WORDING.shape.text.transform(maskPrivate) })).min(1).max(40),
});
export const AiWordingSchema = z.object({ questions: z.array(WORDING) });
/** Only the questions that got a better wording. The others keep their own. */
export const RewordSuccessSchema = AiWordingSchema.extend({ requestId: z.string() });

/** Carries the secret of a saved project. Never put the secret in the address: servers write addresses to their logs. */
export const PROJECT_SECRET_HEADER = "x-project-secret";

export const ReviewSuccessSchema = z.object({ requestId: z.string(), extraction: ExtractionSchema });
export const ReviewErrorSchema = z.object({
  requestId: z.string(),
  // A newer server may send a code this page does not know. The message is still worth showing.
  error: z.object({ code: z.string(), message: z.string() }),
});
