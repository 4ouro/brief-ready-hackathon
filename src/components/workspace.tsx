"use client";

import { Info, Plus } from "lucide-react";
import { animate, domMax, LazyMotion, MotionConfig } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { buildBrief, newDraft, type Draft } from "@/lib/draft";
import { requestReview } from "./api";
import { maskPrivate } from "@/lib/rules/mask";
import { buildReview } from "@/lib/rules/review";
import { announce } from "./announce";
import { BriefView } from "./brief-view";
import { keepDraft, keepPending, saveDraft, updateDraft, useDraft } from "./draft-store";
import { PasteView } from "./paste-view";
import { PrintSheet } from "./print-sheet";
import { QuestionsView } from "./questions-view";
import { RequestCard } from "./request-card";
import { OpenSaved, secretIn } from "./saved";
import { Art } from "./art";
import { KeptReviews } from "./kept-reviews";
import { ThemeButton } from "./theme-button";
import { Card } from "./ui";
import ui from "./ui.module.css";
import styles from "./workspace.module.css";

const VIEWS = [
  { hash: "#questions", label: "Ask your client" },
  { hash: "#brief", label: "Your brief" },
];

function subscribeToHash(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}
/** The open screen lives in the address, so the browser's back button works. */
const useHash = () => useSyncExternalStore(subscribeToHash, () => location.hash, () => "");

/** Starts a new message. The open review is kept on the list, unless the user wants it gone. */
function NewMessageButton({ savedCopies, onStart }: { savedCopies: number; onStart: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [full, setFull] = useState(false);
  return (
    <>
      <button type="button" className={`${ui.button} ${ui.accent}`} onClick={() => { setFull(false); dialog.current!.showModal(); }}>
        <Plus aria-hidden strokeWidth={1.75} /> <span className={styles.newLabel}>New message</span>
      </button>
      <dialog ref={dialog} className={`${styles.dialog} ${styles.wide}`} aria-labelledby="new-title">
        <h2 id="new-title">Start a new message</h2>
        <p>
          Do you want to keep this review? You can open it again from the first screen, with all your changes.
          {savedCopies > 0 && " Deleting it here does not delete the copies you saved with a link."}
        </p>
        {full && <p className={ui.error} role="alert">This browser has no room to keep another review. Save it with a link or as a PDF first, or delete it.</p>}
        <div className={styles.row}>
          <button type="button" className={`${ui.button} ${ui.quiet}`} onClick={() => dialog.current!.close()}>Cancel</button>
          <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={onStart}>Delete it and start new</button>
          <button type="button" className={`${ui.button} ${ui.primary}`} onClick={() => (keepDraft() ? onStart() : setFull(true))}>Keep it and start new</button>
        </div>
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
        <RequestCard message={message} note="The AI is reading this text now." />
        <Card title="Checking each point against the client's words">
          <Art />
        </Card>
      </div>
    </main>
  );
}

export function Workspace({ aiOn, canSave }: { aiOn: boolean; canSave: boolean }) {
  const { draft, saved, kept, problem, unreadable } = useDraft();
  const hash = useHash();
  const view = VIEWS.some((item) => item.hash === hash) ? hash : "#questions";
  const secret = secretIn(hash);
  const [waiting, setWaiting] = useState<string | null>(null);
  const [startText, setStartText] = useState("");
  const running = useRef<AbortController | null>(null);

  // A new screen starts at the top, and screen readers hear its title. The first screen is left alone.
  const screen = waiting !== null ? "waiting" : draft ? view : "paste";
  const lastScreen = useRef<string | null>(null);
  useLayoutEffect(() => {
    const changed = lastScreen.current !== null && lastScreen.current !== screen;
    lastScreen.current = screen;
    if (!changed) return;
    window.scrollTo(0, 0);
    document.getElementById(screen === "paste" ? "message" : "view-title")?.focus({ preventScroll: true });
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const entering = animate(document.querySelectorAll("main > *"), { opacity: [0, 1], y: [12, 0] }, { duration: 0.28, ease: [0.23, 1, 0.32, 1] });
    return () => entering.stop();
  }, [screen]);
  useEffect(() => {
    const events = new AbortController();
    // Leaving the page counts as Cancel. Without this a reload would save a false "no connection" result.
    // Chrome stops the request before "pagehide", and phones may not send "beforeunload", so both are needed.
    for (const leaving of ["beforeunload", "pagehide"]) {
      window.addEventListener(leaving, () => running.current?.abort(), { signal: events.signal });
    }
    // A button can remove itself, for example "Remove". Keyboard users then continue at the heading of its card.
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
    if (!retried) keepPending(message);
    try {
      const { data: extraction, problem: aiProblem } = await requestReview(message, controller.signal);
      if (!retried) {
        // Another tab can have finished a review meanwhile. It goes on the list and is not overwritten.
        keepDraft();
        saveDraft(newDraft(message, extraction, aiProblem));
        keepPending(null);
      }
      else {
        updateDraft((current) => {
          const same = current.message === retried.message && JSON.stringify(current.extraction) === JSON.stringify(retried.extraction);
          if (!same) return current;
          if (!extraction) return { ...current, aiNote: aiProblem };
          // Labels and edits belong to the old points by position, so they cannot be kept for the new ones.
          return { ...current, extraction, aiNote: null, labels: {}, edits: {} };
        });
      }
      // After a first try the page itself gives the reason, so it is not said twice.
      announce(extraction ? "Your questions are ready" : retried ? `${aiProblem} ${retried.extraction ? "Your points are unchanged." : "The basic check is ready."}` : "The AI did not finish. The basic check is ready.");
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
    keepPending(null);
    setStartText("");
    history.replaceState(null, "", location.pathname);
    saveDraft(null);
  }

  const result = draft && buildReview(draft.message, draft.extraction, draft);
  const brief = result && buildBrief(result, draft);
  const showDraft = draft && result && waiting === null;
  return (
    <LazyMotion features={domMax} strict>
    <MotionConfig reducedMotion="user" transition={{ duration: 0.28, ease: [0.23, 1, 0.32, 1] }}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <span className={styles.brand}>BriefReady</span>
          {showDraft && (
            // The header stays in place while the page scrolls, so its moving parts are measured from the header.
            <m.nav layoutRoot className={styles.tabs} aria-label="Screens">
              {VIEWS.map((item, index) => (
                <a key={item.hash} href={item.hash} aria-current={item.hash === view ? "page" : undefined}>
                  {item.hash === view && <m.span layoutId="current-step" className={styles.current} />}
                  <span aria-hidden className={styles.step}>{index + 1}</span>
                  <span>{item.label}</span>
                </a>
              ))}
            </m.nav>
          )}
          <div className={styles.actions}>
            {screen === "paste" && kept.length > 0 && <KeptReviews kept={kept} />}
            {showDraft && <NewMessageButton savedCopies={saved.copies.length} onStart={startNew} />}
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
        <PasteView aiOn={aiOn} canSave={canSave} startText={startText} onReview={review} />
      ) : view === "#brief" ? (
        <BriefView draft={draft} review={result} brief={brief!} saved={canSave ? saved : null} />
      ) : (
        <QuestionsView draft={draft} review={result} aiOn={aiOn} onRetry={aiOn ? () => review(draft.message, true, draft) : null} />
      )}
      {showDraft && <PrintSheet brief={brief!} name={draft.name} />}
      {secret && <OpenSaved key={secret} secret={secret} />}
    </MotionConfig>
    </LazyMotion>
  );
}
