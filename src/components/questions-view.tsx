"use client";

import { CalendarClock, CircleDollarSign, SquareDashedMousePointer, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { questionsAsText, TOP_QUESTIONS } from "@/lib/draft";
import { EFFECTS, type Effect } from "@/lib/rules/decisions";
import type { Review } from "@/lib/rules/review";
import { Card, CopyButton } from "./ui";
import ui from "./ui.module.css";
import styles from "./workspace.module.css";

const GROUP: Record<Effect, { title: string; icon: LucideIcon }> = {
  price: { title: "These change the price", icon: CircleDollarSign },
  deadline: { title: "This changes the deadline", icon: CalendarClock },
  scope: { title: "These change the scope", icon: SquareDashedMousePointer },
};

export function QuestionsView({ review }: { review: Review }) {
  const [showAll, setShowAll] = useState(false);
  const all = review.questions;
  const shown = showAll ? all : all.slice(0, TOP_QUESTIONS);
  const hidden = all.length - shown.length;

  return (
    <main className={`${styles.main} ${styles.narrow} ${styles.stack}`}>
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
    </main>
  );
}
