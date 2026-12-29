import { connection } from "next/server";
import { Workspace } from "@/components/workspace";
import { readConfig } from "@/server/config";

export default async function Page() {
  // Drawn for each request, because the security policy needs a new nonce every time.
  await connection();
  const config = readConfig();
  return <Workspace aiOn={config.AI_MODE === "on"} canSave={!!config.MONGODB_URI} />;
}
