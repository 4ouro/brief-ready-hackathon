import { useSyncExternalStore } from "react";
import { DraftSchema, type Draft } from "@/lib/draft";

const KEY = "briefready.draft";

type State = {
  draft: Draft | null;
  /** Something the user should know about saving. */
  problem: string | null;
};
const EMPTY: State = { draft: null, problem: null };

let state: State | undefined;
const listeners = new Set<() => void>();

function load(): State {
  try {
    const saved = localStorage.getItem(KEY);
    if (!saved) return EMPTY;
    const result = DraftSchema.safeParse(JSON.parse(saved));
    if (result.success) return { draft: result.data, problem: null };
    console.warn("The saved draft has an unknown shape", result.error.issues.map((issue) => issue.path.join(".")));
  } catch (error) {
    // Only the name: a JSON error can quote the client's message.
    console.warn("The saved draft could not be read", error instanceof Error ? error.name : "");
  }
  return { draft: null, problem: "Your last draft could not be opened, so you are starting with an empty page." };
}

function set(next: State) {
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  // Keeps two tabs on the same draft. The last change wins.
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) set(load());
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export const useDraft = () => useSyncExternalStore(subscribe, () => (state ??= load()), () => EMPTY);

/** Keeps the draft on this device. Null deletes it. */
export function saveDraft(draft: Draft | null) {
  let problem: string | null = null;
  try {
    if (draft) localStorage.setItem(KEY, JSON.stringify(draft));
    else localStorage.removeItem(KEY);
  } catch (error) {
    console.warn("The draft could not be saved", error);
    problem = "This browser does not let us save your draft. Copy your work before you close the page.";
  }
  set({ draft, problem });
}

/** Changes the newest draft, so two quick changes cannot undo each other. */
export function updateDraft(change: (draft: Draft) => Draft) {
  if (state?.draft) saveDraft(change(state.draft));
}
