export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    try {
      const { readConfig } = await import("@/server/config");
      // Creates the client without connecting, so a badly written database address is also found now.
      if (readConfig().MONGODB_URI) (await import("@/server/db")).getDb();
    } catch (error) {
      // Next only prints an error from here and keeps running, so every page would fail. Stop instead.
      console.error("The server cannot start.", error instanceof Error ? error.message : error);
      process.exit(1);
    }
  }
}
