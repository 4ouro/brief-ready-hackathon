"use client";

import * as m from "motion/react-m";
import { useId, useRef, useState, type FormEvent } from "react";
import { answerDecision, confirmPoint, type Draft } from "@/lib/draft";
import { isAbout } from "@/lib/rules/decisions";
import type { Review } from "@/lib/rules/review";
import { announce } from "./announce";
import { updateDraft } from "./draft-store";
import ui from "./ui.module.css";
import styles from "./workspace.module.css";

/** How the answer to an open item is stored: as the answer to a checklist decision, or as the user's words for an unclear point. */
export function answerTo(review: Review, id: string): (draft: Draft, text: string) => Draft {
  const point = review.unclear.find((other) => other.id === id);
  const decision = review.open.find((other) => (point ? other.id === point.topic && isAbout(other, point.quote) : other.id === id));
  return (draft, text) => (decision ? answerDecision(draft, decision.id, text) : confirmPoint(draft, review, id, text));
}

/** Lets the user write down an answer they already know. */
export function Answer({ label, save }: { label: string; save: (draft: Draft, text: string) => Draft }) {
  const [open, setOpen] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const cancel = () => {
    setOpen(false);
    setCancelled(true);
  };
  if (!open) {
    return (
      <button type="button" className={`${ui.button} ${ui.quiet} ${styles.itemAction}`} autoFocus={cancelled} onClick={() => setOpen(true)} aria-label={`Add answer for ${label}`}>
        Add answer
      </button>
    );
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const text = input.current!.value.trim();
    if (!text) return input.current!.focus();
    updateDraft((draft) => save(draft, text));
    announce(`Added to the brief: ${text}`);
  }
  return (
    <m.form initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className={styles.answer} onSubmit={submit} onKeyDown={(event) => event.key === "Escape" && cancel()}>
      <label className={ui.help} htmlFor={id}>Your answer. It goes into the brief as your words, not the client&apos;s.</label>
      <input ref={input} id={id} className={ui.field} maxLength={300} autoComplete="off" autoFocus />
      <div className={styles.row}>
        <button type="submit" className={`${ui.button} ${ui.secondary}`}>Save answer</button>
        <button type="button" className={`${ui.button} ${ui.quiet}`} onClick={cancel}>Cancel</button>
      </div>
    </m.form>
  );
}
