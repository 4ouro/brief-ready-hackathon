"use client";

import { CircleHelp, Info, Moon, Plus, Sun } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { newDraft, type Draft } from "@/lib/draft";
import { requestReview } from "./request-review";
import { maskPrivate } from "@/lib/rules/mask";
import { buildReview } from "@/lib/rules/review";
import { announce } from "./announce";
import { BriefView } from "./brief-view";
import { saveDraft, updateDraft, useDraft } from "./draft-store";
import { PasteView } from "./paste-view";
import { QuestionsView } from "./questions-view";
import { RequestCard } from "./request-card";
import { ReviewView } from "./review-view";
import { Card } from "./ui";
import ui from "./ui.module.css";
import styles from "./workspace.module.css";

const VIEWS = [
  { hash: "#review", label: "Review" },
  { hash: "#brief", label: "Brief" },
  { hash: "#questions", label: "Questions" },
];

function subscribeToHash(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}
/** The open screen lives in the address, so the browser's back button works. */
function useView() {
  const hash = useSyncExternalStore(subscribeToHash, () => location.hash, () => "");
  return VIEWS.some((view) => view.hash === hash) ? hash : "#review";
}

function ThemeButton() {
  function toggle() {
    const root = document.documentElement;
    const dark = root.dataset.theme !== "dark";
    if (dark) root.dataset.theme = "dark";
    else delete root.dataset.theme;
    try {
      localStorage.setItem("briefready.theme", dark ? "dark" : "light");
    } catch (error) {
      console.warn("The theme was not saved", error);
    }
  }
  return (
    <button type="button" className={`${ui.button} ${ui.iconOnly}`} aria-label="Switch between light and dark" onClick={toggle}>
      <Moon aria-hidden strokeWidth={1.75} className="light-only" />
      <Sun aria-hidden strokeWidth={1.75} className="dark-only" />
    </button>
  );
}

function NewMessageButton({ onConfirm }: { onConfirm: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={() => dialog.current!.showModal()}>
        <Plus aria-hidden strokeWidth={1.75} /> New message
      </button>
      <dialog ref={dialog} className={styles.dialog} aria-labelledby="new-title">
        <h2 id="new-title">Delete this review?</h2>
        <p>The message, your brief and your changes will be removed from this browser. This cannot be undone.</p>
        <form method="dialog" className={styles.row}>
          <button className={`${ui.button} ${ui.secondary}`}>Keep it</button>
          <button className={`${ui.button} ${ui.primary}`} onClick={onConfirm}>Delete and start new</button>
        </form>
      </dialog>
    </>
  );
}

function Waiting({ message, onCancel }: { message: string; onCancel: () => void }) {
  return (
    <main className={`${styles.main} ${styles.stack}`} aria-busy>
      <div className={`${styles.row} ${styles.between}`}>
        <h1 id="view-title" tabIndex={-1}>Reading the message</h1>
        <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={onCancel}>Cancel</button>
      </div>
      <div className={styles.columns}>
        <RequestCard message={message} />
        <Card icon={CircleHelp} title="Checking each point against the client's words">
          <div className={styles.skeleton} aria-hidden>
            <span /><span /><span /><span /><span /><span />
          </div>
        </Card>
      </div>
    </main>
  );
}

export function Workspace({ aiOn }: { aiOn: boolean }) {
  const { draft, problem, unreadable } = useDraft();
  const view = useView();
  const [waiting, setWaiting] = useState<string | null>(null);
  const [startText, setStartText] = useState("");
  const running = useRef<AbortController | null>(null);

  // A new screen starts at the top, and screen readers hear its title. The first screen is left alone.
  const screen = waiting !== null ? "waiting" : draft ? view : "paste";
  const lastScreen = useRef<string | null>(null);
  useEffect(() => {
    const changed = lastScreen.current !== null && lastScreen.current !== screen;
    lastScreen.current = screen;
    if (!changed) return;
    window.scrollTo(0, 0);
    document.getElementById(screen === "paste" ? "message" : "view-title")?.focus({ preventScroll: true });
  }, [screen]);
  useEffect(() => {
    const events = new AbortController();
    // Leaving the page counts as Cancel. Without this a reload would save a false "no connection" result.
    // Chrome stops the request before "pagehide", and phones may not send "beforeunload", so both are needed.
    for (const leaving of ["beforeunload", "pagehide"]) {
      window.addEventListener(leaving, () => running.current?.abort(), { signal: events.signal });
    }
    // A button can remove itself, for example "Mark unclear". Keyboard users then continue at the heading of its card.
    const keepPlace = ({ target }: Event) => {
      const card = (target as Element).closest?.("section[aria-labelledby]");
      setTimeout(() => {
        if (document.activeElement !== document.body || (target as Element).isConnected) return;
        card?.querySelector("h2")?.focus({ preventScroll: true });
      });
    };
    document.addEventListener("click", keepPlace, { capture: true, signal: events.signal });
    document.addEventListener("keydown", keepPlace, { capture: true, signal: events.signal });
    return () => {
      events.abort();
      running.current?.abort();
    };
  }, []);

  /**
   * `retried` is the draft to improve. The user can change or delete it in another tab while the AI works,
   * so the answer goes into the newest draft, and only when its message and points are still the same.
   */
  async function review(text: string, useAi: boolean, retried?: Draft) {
    const message = maskPrivate(text.trim());
    if (!useAi) {
      saveDraft(newDraft(message, null, aiOn ? "You chose to check without the AI." : "The AI is off."));
      return;
    }
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    setStartText(text);
    setWaiting(message);
    try {
      const { extraction, problem: aiProblem } = await requestReview(message, controller.signal);
      if (!retried) saveDraft(newDraft(message, extraction, aiProblem));
      else {
        updateDraft((current) => {
          const same = current.message === retried.message && JSON.stringify(current.extraction) === JSON.stringify(retried.extraction);
          if (!same) return current;
          if (!extraction) return { ...current, aiNote: aiProblem };
          // Labels and edits belong to the old points by position, so they cannot be kept for the new ones.
          return { ...current, extraction, aiNote: null, labels: {}, edits: {} };
        });
      }
      announce(extraction ? "The review is ready" : `${aiProblem} ${retried?.extraction ? "Your points are unchanged." : "The basic check is ready."}`);
    } catch (error) {
      // Cancelled. If a newer review has started, it owns the screen now.
      if (!controller.signal.aborted) throw error;
    } finally {
      if (running.current === controller) {
        running.current = null;
        setWaiting(null);
      }
    }
  }

  function startNew() {
    setStartText("");
    history.replaceState(null, "", location.pathname);
    saveDraft(null);
  }

  const result = draft && buildReview(draft.message, draft.extraction, draft);
  const showDraft = draft && result && waiting === null;
  return (
    <>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <span className={styles.brand}>BriefReady</span>
          {showDraft && (
            <nav className={styles.tabs} aria-label="Screens">
              {VIEWS.map(({ hash, label }) => (
                <a key={hash} href={hash} aria-current={hash === view ? "page" : undefined}>{label}</a>
              ))}
            </nav>
          )}
          <div className={styles.actions}>
            {showDraft && <NewMessageButton onConfirm={startNew} />}
            <ThemeButton />
          </div>
        </div>
      </header>
      {problem && (
        <div className={`${styles.main} ${styles.problem}`}>
          <div className={ui.notice} role="alert"><Info aria-hidden strokeWidth={1.75} /><div>{problem}</div>
            {unreadable && <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={() => {
                  saveDraft(null);
                  document.getElementById("message")?.focus();
                }}
              >Delete it</button>}
          </div>
        </div>
      )}
      {waiting !== null ? (
        <Waiting message={waiting} onCancel={() => running.current?.abort()} />
      ) : !showDraft ? (
        <PasteView aiOn={aiOn} startText={startText} onReview={review} />
      ) : view === "#brief" ? (
        <BriefView draft={draft} review={result} />
      ) : view === "#questions" ? (
        <QuestionsView review={result} />
      ) : (
        <ReviewView draft={draft} review={result} onRetry={aiOn ? () => review(draft.message, true, draft) : null} />
      )}
    </>
  );
}
