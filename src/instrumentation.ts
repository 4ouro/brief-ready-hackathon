export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { readConfig } = await import("@/server/config");
  // Creates the client without connecting, so a badly written database address also stops the server at once.
  if (readConfig().MONGODB_URI) (await import("@/server/db")).getDb();
}
