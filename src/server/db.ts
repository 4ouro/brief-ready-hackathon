import "server-only";
import { MongoClient, type Db } from "mongodb";
import { readConfig } from "@/server/config";

let client: MongoClient | undefined;

/** The one database connection of this server process. The driver connects on first use, and again after a failure. */
export function getDb(): Db {
  if (!client) {
    const uri = readConfig().MONGODB_URI;
    if (!uri) throw new Error("The database was used while saving is off. Set MONGODB_URI, see .env.example.");
    client = new MongoClient(uri, {
      appName: "brief-ready",
      maxPoolSize: 10,
      // The driver's single `timeoutMS` setting has no effect in version 8, so each step has its own limit.
      serverSelectionTimeoutMS: 5_000,
      connectTimeoutMS: 5_000,
      waitQueueTimeoutMS: 5_000,
      socketTimeoutMS: 10_000,
    });
  }
  return client.db("briefready");
}
