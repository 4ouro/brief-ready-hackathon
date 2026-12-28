import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { DraftSchema, type Draft, type SavedProject } from "@/lib/draft";
import { maskContacts } from "@/lib/rules/mask";
import * as repo from "@/server/project-repo";

const KEEP_MS = 30 * 24 * 60 * 60_000;

/** The secret is the only way in, and only its hash is stored. A copy of the database opens nothing. */
const idOf = (secret: string) => createHash("sha256").update(secret).digest("hex");

/** Every save is a new project, so two saves at once cannot overwrite each other. */
export async function saveProject(draft: Draft): Promise<{ secret: string; expiresAt: string }> {
  const secret = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + KEEP_MS);
  // The browser has already masked the message. It is repeated for callers that did not.
  const masked = { ...draft, message: maskContacts(draft.message) };
  await repo.insertProject({ _id: idOf(secret), draft: JSON.stringify(masked), expiresAt });
  return { secret, expiresAt: expiresAt.toISOString() };
}

/** Null when the project never existed, was deleted or has expired. */
export async function openProject(secret: string): Promise<SavedProject | null> {
  const row = await repo.findProject(idOf(secret), new Date());
  if (!row) return null;
  const draft = DraftSchema.safeParse(JSON.parse(row.draft));
  if (!draft.success) throw Object.assign(new Error("A saved project has an unknown shape"), { code: "unknown_shape" });
  return { draft: draft.data, expiresAt: row.expiresAt.toISOString() };
}

/** False when there was nothing to delete. */
export const deleteProject = (secret: string): Promise<boolean> => repo.deleteProject(idOf(secret));
