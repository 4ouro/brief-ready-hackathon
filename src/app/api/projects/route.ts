import { PROJECT_SECRET_HEADER } from "@/lib/contract";
import { SaveRequestSchema } from "@/lib/draft";
import { readConfig } from "@/server/config";
import { isJson, isOtherSite, NO_STORE, parseJson, readBody, refuser } from "@/server/http";
import { addressOf, takeProjectCall } from "@/server/limit";
import { log } from "@/server/log";
import { deleteProject, openProject, saveProject } from "@/server/project-service";

export const runtime = "nodejs";

/** Real drafts are far smaller. This leaves room for long messages in any language. */
const MAX_BODY_BYTES = 256 * 1024;

type Refuse = ReturnType<typeof refuser>;

/** The checks every call shares. Database failures are logged here, once. */
async function handle(
  request: Request,
  action: "save" | "open" | "delete",
  run: (requestId: string, refuse: Refuse) => Promise<Response>,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const refuse = refuser(`project_${action}_refused`, requestId);
  if (isOtherSite(request)) return refuse(403, "not_allowed", "Projects can only be used from the BriefReady page.");
  if (!readConfig().MONGODB_URI) return refuse(503, "save_off", "Saving projects is switched off on this site.");

  const limit = takeProjectCall(addressOf(request.headers));
  if (!limit.ok) {
    const wait = Math.ceil(limit.retryAfterSeconds / 60);
    return refuse(429, limit.reason, `Too many requests for now. Try again in ${wait} minutes.`, { "Retry-After": String(limit.retryAfterSeconds) });
  }

  try {
    return await run(requestId, refuse);
  } catch (error) {
    // Only the name and code: the text of a database error can hold addresses or data.
    const { name, code } = error as { name?: string; code?: string | number };
    log("error", `project_${action}_failed`, { requestId, error: name, code });
    return refuse(503, "save_failed", `We could not ${action} the project. Try again in a minute.`);
  }
}

const secretOf = (request: Request) => {
  const secret = request.headers.get(PROJECT_SECRET_HEADER) ?? "";
  return /^[\w-]{43}$/.test(secret) ? secret : null;
};
const notFound = (refuse: Refuse) => refuse(404, "not_found", "There is no project for this link. It may have been deleted, or its 30 days are over.");

export const POST = (request: Request) =>
  handle(request, "save", async (requestId, refuse) => {
    if (!isJson(request)) return refuse(415, "bad_request", "Send the project as JSON.");
    const body = await readBody(request, MAX_BODY_BYTES);
    if (body === null) return refuse(413, "too_large", "The project is too large to save.");
    const parsed = SaveRequestSchema.safeParse(parseJson(body));
    if (!parsed.success) return refuse(400, "bad_request", "The project has a shape we do not know. Reload the page and try again.");

    const saved = await saveProject(parsed.data.draft);
    log("info", "project_saved", { requestId, chars: body.length });
    return Response.json({ requestId, ...saved }, { status: 201, headers: NO_STORE });
  });

export const GET = (request: Request) =>
  handle(request, "open", async (requestId, refuse) => {
    const secret = secretOf(request);
    const project = secret && (await openProject(secret));
    if (!project) return notFound(refuse);
    log("info", "project_opened", { requestId });
    return Response.json({ requestId, ...project }, { headers: NO_STORE });
  });

export const DELETE = (request: Request) =>
  handle(request, "delete", async (requestId, refuse) => {
    const secret = secretOf(request);
    if (!secret || !(await deleteProject(secret))) return notFound(refuse);
    log("info", "project_deleted", { requestId });
    return new Response(null, { status: 204, headers: NO_STORE });
  });
