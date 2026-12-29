import { useSyncExternalStore } from "react";
import { z } from "zod";
import { DraftSchema, type Draft } from "@/lib/draft";

const KEY = "briefready.draft";
const SAVED_KEY = "briefready.saved";
const KEPT_KEY = "briefready.kept";
const PENDING_KEY = "briefready.pending";

/** The copies of this draft on the server, newest first. `last` is the newest copy as text, to see whether the draft changed since. */
const SavedSchema = z.object({
  copies: z.array(z.object({ secret: z.string(), expiresAt: z.iso.datetime() })),
  last: z.string(),
});
export type Saved = z.infer<typeof SavedSchema>;
const NOT_SAVED: Saved = { copies: [], last: "" };

/** A review the user put aside to start another one. It keeps its changes and the links to its saved copies. */
const KeptSchema = z.object({ id: z.string(), keptAt: z.iso.datetime(), draft: DraftSchema, saved: SavedSchema });
export type Kept = z.infer<typeof KeptSchema>;

type State = {
  draft: Draft | null;
  saved: Saved;
  /** Newest first. */
  kept: Kept[];
  /** Something the user should know about saving. */
  problem: string | null;
  /** True when something is stored that this page cannot read. It can hold the client's message, so the user can delete it. */
  unreadable?: true;
};
const EMPTY: State = { draft: null, saved: NOT_SAVED, kept: [], problem: null };

let state: State | undefined;
const listeners = new Set<() => void>();

const CANNOT_SAVE = "This browser does not let us save your draft. Copy your work before you close the page.";

function loadSaved(): Saved {
  try {
    const result = SavedSchema.safeParse(JSON.parse(localStorage.getItem(SAVED_KEY) ?? "null"));
    return result.success ? result.data : NOT_SAVED;
  } catch (error) {
    console.warn("The list of saved copies could not be read", error instanceof Error ? error.name : "");
    return NOT_SAVED;
  }
}

function loadKept(): Kept[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEPT_KEY) ?? "[]");
    return Array.isArray(list) ? list.flatMap((item) => KeptSchema.safeParse(item).data ?? []) : [];
  } catch (error) {
    console.warn("The kept reviews could not be read", error instanceof Error ? error.name : "");
    return [];
  }
}

function load(): State {
  let saved: string | null;
  try {
    saved = localStorage.getItem(KEY);
  } catch (error) {
    console.warn("The browser blocks storage", error instanceof Error ? error.name : "");
    return { ...EMPTY, problem: CANNOT_SAVE };
  }
  const kept = loadKept();
  if (!saved) return { ...EMPTY, kept };
  try {
    const result = DraftSchema.safeParse(JSON.parse(saved));
    if (result.success) return { draft: result.data, saved: loadSaved(), kept, problem: null };
    console.warn("The saved draft has an unknown shape", result.error.issues.map((issue) => issue.path.join(".")));
  } catch (error) {
    // Only the name: a JSON error can quote the client's message.
    console.warn("The saved draft could not be read", error instanceof Error ? error.name : "");
  }
  return { ...EMPTY, kept, problem: "Your last draft could not be opened, so you are starting with an empty page.", unreadable: true };
}

function set(next: State) {
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  // Keeps two tabs on the same draft. The last change wins.
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === SAVED_KEY || event.key === KEPT_KEY || event.key === null) set(load());
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export const useDraft = () => useSyncExternalStore(subscribe, () => (state ??= load()), () => EMPTY);

/** Keeps the draft on this device. Null deletes it, with the links to its saved copies. The copies stay on the server until their date. */
export function saveDraft(draft: Draft | null, saved: Saved = draft ? (state?.saved ?? NOT_SAVED) : NOT_SAVED) {
  let problem: string | null = null;
  try {
    if (draft) localStorage.setItem(KEY, JSON.stringify(draft));
    else localStorage.removeItem(KEY);
    if (saved.copies.length > 0) localStorage.setItem(SAVED_KEY, JSON.stringify(saved));
    else localStorage.removeItem(SAVED_KEY);
  } catch (error) {
    console.warn("The draft could not be saved", error instanceof Error ? error.name : "");
    problem = CANNOT_SAVE;
  }
  set({ draft, saved, kept: state?.kept ?? [], problem });
}

/** Changes the newest draft, so two quick changes cannot undo each other. */
export function updateDraft(change: (draft: Draft) => Draft) {
  if (state?.draft) saveDraft(change(state.draft));
}

export function updateSaved(change: (saved: Saved) => Saved) {
  if (state?.draft) saveDraft(state.draft, change(state.saved));
}

function storeKept(kept: Kept[]): boolean {
  try {
    if (kept.length > 0) localStorage.setItem(KEPT_KEY, JSON.stringify(kept));
    else localStorage.removeItem(KEPT_KEY);
  } catch (error) {
    console.warn("The kept reviews could not be stored", error instanceof Error ? error.name : "");
    return false;
  }
  set({ ...(state ?? EMPTY), kept });
  return true;
}

/** Puts the open review on the list. False when the browser has no room, and then nothing has changed. */
export function keepDraft(): boolean {
  if (!state?.draft) return true;
  const { draft, saved, kept } = state;
  const text = JSON.stringify(draft);
  const others = kept.filter((item) => JSON.stringify(item.draft) !== text);
  return storeKept([{ id: crypto.randomUUID(), keptAt: new Date().toISOString(), draft, saved }, ...others]);
}

/** Opens a review from the list. It leaves the list only after it is stored as the open one, so it cannot get lost in between. */
export function openKept(id: string) {
  const item = state?.kept.find((other) => other.id === id);
  if (!item || !keepDraft()) return;
  saveDraft(item.draft, item.saved);
  if (!state?.problem) deleteKept(id);
}

export const deleteKept = (id: string) => storeKept((state?.kept ?? []).filter((item) => item.id !== id));

/** Keeps the message while the AI reads it, for this tab only, so a reload does not lose it. Null forgets it. */
export function keepPending(message: string | null) {
  try {
    if (message) sessionStorage.setItem(PENDING_KEY, message);
    else sessionStorage.removeItem(PENDING_KEY);
  } catch (error) {
    console.warn("The message could not be kept", error instanceof Error ? error.name : "");
  }
}
export function readPending(): string | null {
  try {
    return sessionStorage.getItem(PENDING_KEY);
  } catch {
    return null; // Storage is blocked. The page already says that nothing can be saved.
  }
}
