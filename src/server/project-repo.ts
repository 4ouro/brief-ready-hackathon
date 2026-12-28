import "server-only";
import type { Collection } from "mongodb";
import { getDb } from "@/server/db";

/** One saved project. `draft` is JSON text, because the draft has keys that MongoDB could read as commands. */
export type ProjectRow = { _id: string; draft: string; expiresAt: Date };

let indexReady: Promise<string> | undefined;

async function projects(): Promise<Collection<ProjectRow>> {
  const collection = getDb().collection<ProjectRow>("projects");
  // MongoDB deletes each row soon after its `expiresAt`. Creating an index that exists does nothing.
  indexReady ??= collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  try {
    await indexReady;
  } catch (error) {
    indexReady = undefined; // The next call tries again.
    throw error;
  }
  return collection;
}

export async function insertProject(row: ProjectRow): Promise<void> {
  await (await projects()).insertOne(row);
}

/** Checks the date too: MongoDB removes old rows about once a minute, not at the exact second. */
export async function findProject(id: string, now: Date): Promise<ProjectRow | null> {
  return (await projects()).findOne({ _id: id, expiresAt: { $gt: now } });
}

export async function deleteProject(id: string): Promise<boolean> {
  return (await (await projects()).deleteOne({ _id: id })).deletedCount === 1;
}
