import { connection } from "next/server";
import { Workspace } from "@/components/workspace";
import { readConfig } from "@/server/config";

export default async function Page() {
  // Drawn for each request, because the security policy needs a new nonce every time.
  await connection();
  return <Workspace aiOn={readConfig().AI_MODE === "on"} />;
}
