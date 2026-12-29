"use client";

import { CalendarClock, CircleDollarSign, MessageSquareText, Sparkles, SquareDashedMousePointer, Undo2, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { questionsAsText, TOP_QUESTIONS, withWording, type Draft } from "@/lib/draft";
import { EFFECTS, type Effect } from "@/lib/rules/decisions";
import type { Review } from "@/lib/rules/review";
import { announce } from "./announce";
import { requestWording } from "./api";
import { updateDraft } from "./draft-store";
import { Card, CopyButton } from "./ui";
import ui from "./ui.module.css";
import styles from "./workspace.module.css";

const GROUP: Record<Effect, { title: string; icon: LucideIcon }> = {
  price: { title: "These change the price", icon: CircleDollarSign },
  deadline: { title: "This changes the deadline", icon: CalendarClock },
  scope: { title: "These change the scope", icon: SquareDashedMousePointer },
};

export function QuestionsView({ draft, review, aiOn }: { draft: Draft; review: Review; aiOn: boolean }) {
  const [showAll, setShowAll] = useState(false);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const all = withWording(review.questions, draft);
  const reworded = review.questions.some((question) => draft.wording[question.text] !== undefined);

  async function reword() {
    setWorking(true);
    const asked = review.questions;
    const { data, problem: failed } = await requestWording(draft.message, asked);
    setWorking(false);
    setProblem(failed);
    if (!data) return;
    // The questions can change in another tab while the AI works. Each wording stays with the question it was made for.
    const wording = Object.fromEntries(data.questions.map(({ id, text }) => [asked.find((question) => question.id === id)!.text, text]));
    updateDraft((current) => (current.message === draft.message ? { ...current, wording: { ...current.wording, ...wording } } : current));
    const count = data.questions.length;
    announce(count === 0 ? "The questions already fit this project" : `${count} ${count === 1 ? "question fits" : "questions fit"} your project now`);
  }
  const shown = showAll ? all : all.slice(0, TOP_QUESTIONS);
  const hidden = all.length - shown.length;

  return (
    <main className={`${styles.main} ${styles.stack}`}>
      <div className={`${styles.row} ${styles.between}`}>
        <h1 id="view-title" tabIndex={-1}>Questions</h1>
        {shown.length > 0 && (
          <CopyButton kind="primary" label={shown.length === 1 ? "Copy question" : `Copy ${shown.length} questions`} text={questionsAsText(shown)} />
        )}
      </div>
      {shown.length === 0 ? (
        <p className={styles.empty}>There is nothing left to ask. Your brief covers the whole checklist.</p>
      ) : (
        <p className={styles.empty}>Send these before you quote. The ones that change the price come first.</p>
      )}
      {aiOn && all.length > 0 && (
        <div className={styles.row}>
          {reworded ? (
            <button type="button" className={`${ui.button} ${ui.quiet}`} onClick={() => updateDraft((current) => ({ ...current, wording: {} }))}>
              <Undo2 aria-hidden strokeWidth={1.75} /> Back to the standard words
            </button>
          ) : (
            <button type="button" className={`${ui.button} ${ui.secondary}`} disabled={working} onClick={reword}>
              <Sparkles aria-hidden strokeWidth={1.75} /> {working ? "Rewording the questions" : "Fit the words to this project"}
            </button>
          )}
          {problem && <p className={ui.error} role="alert">{problem} The questions below still work.</p>}
        </div>
      )}
      {shown.length > 0 && <div className={`${styles.columns} ${styles.columnsBrief}`}><div className={styles.stack}>
      {EFFECTS.map((effect) => {
        const group = shown.filter((question) => question.effect === effect);
        if (group.length === 0) return null;
        return (
          <Card key={effect} icon={GROUP[effect].icon} title={GROUP[effect].title}>
            <ol className={styles.questions}>
              {group.map((question) => (
                <li key={question.id} className={styles.question}>
                  <span className={styles.number}>{shown.indexOf(question) + 1}.</span>
                  <span>{question.text}</span>
                  <CopyButton iconOnly label={`Copy question ${shown.indexOf(question) + 1}`} text={question.text} />
                </li>
              ))}
            </ol>
          </Card>
        );
      })}
      {(hidden > 0 || showAll) && all.length > TOP_QUESTIONS && (
        <div>
          <button type="button" className={`${ui.button} ${ui.secondary}`} aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
            {showAll ? "Show fewer" : `Show ${hidden} more`}
          </button>
        </div>
      )}
      </div>
        <div className={styles.sticky}>
          <Card icon={MessageSquareText} title="Message to your client">
            <p className={styles.letter}>{questionsAsText(shown)}</p>
            <p className={ui.help}>This is exactly what the copy button gives you. Paste it into your chat or email.</p>
          </Card>
        </div>
      </div>}
    </main>
  );
}
