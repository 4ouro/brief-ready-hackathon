import "server-only";
import { z } from "zod";

const AiSchema = z.discriminatedUnion("AI_MODE", [
  z.object({ AI_MODE: z.literal("off") }),
  z.object({
    AI_MODE: z.literal("on"),
    ANTHROPIC_API_KEY: z.string().startsWith("sk-ant-"),
  }),
]);

/** Without a database, saving is off and everything else works. An empty line in .env counts as not set. */
const ConfigSchema = AiSchema.and(
  z.object({ MONGODB_URI: z.literal("").or(z.string().regex(/^mongodb(\+srv)?:\/\//, "must start with mongodb:// or mongodb+srv://")).optional() }),
);

/** Reads the settings. Called at startup, so a wrong setting stops the server at once. */
export function readConfig() {
  const result = ConfigSchema.safeParse(process.env);
  if (result.success) return result.data;
  throw new Error(
    `Settings are missing or wrong: ${z.prettifyError(result.error)}\nSet AI_MODE to "on" or "off". With "on", also set ANTHROPIC_API_KEY. MONGODB_URI is optional. See .env.example.`,
  );
}
