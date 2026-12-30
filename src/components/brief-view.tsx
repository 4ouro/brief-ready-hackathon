"use client";

import { FileDown, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  briefAsText, checklistAsText, checklistLines, confirmPoint, editLine, questionName, SECTION_TITLE,
  type BriefLine, type BriefSection, type Draft, type Section,
} from "@/lib/draft";
import { isAbout } from "@/lib/rules/decisions";
import type { Review } from "@/lib/rules/review";
import { announce } from "./announce";
import { updateDraft, type Saved } from "./draft-store";
import { printBrief } from "./print-sheet";
import { AnswerBox } from "./questions-view";
import { SaveButton } from "./saved";
import { Card, CopyButton } from "./ui";
import ui from "./ui.module.css";
import styles from "./workspace.module.css";

function Line({ line, section }: { line: BriefLine; section: Section }) {
  const [text, setText] = useState(line.text);
  // Shows a change made elsewhere, such as in another tab. Spaces the user is still typing are left alone.
  const [saved, setSaved] = useState(line.text);
  if (saved !== line.text) {
    setSaved(line.text);
    if (text.trim() !== line.text) setText(line.text);
  }
  const remove = () => {
    updateDraft((draft) => editLine(draft, line.id, ""));
    // The user's own lines and answers are gone. A line from the message can be put back.
    announce(line.quote ? "Removed from the brief. It is one of your questions now." : "Removed from the brief");
  };
  const source =
    line.from === "edited" ? "Edited by you." : line.from === "you" ? (line.quote ? "Confirmed by you." : "Added by you.") : "";
  return (
    <li className={styles.line}>
      <textarea
        className={ui.field}
        rows={1}
        maxLength={1000}
        value={text}
        aria-label={`${SECTION_TITLE[section]}, line`}
        title={[source, line.quote && `Client: \u201c${line.quote}\u201d`].filter(Boolean).join(" ")}
        // A line is one line. An Enter that picks a word on a Chinese or Japanese keyboard still works.
        onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && event.preventDefault()}
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          // An empty box is only removed when the user leaves it, so they can clear it and type again.
          if (next.trim()) updateDraft((draft) => editLine(draft, line.id, next));
        }}
        onBlur={() => {
          if (!text.trim()) remove();
        }}
      />
      <button type="button" className={`${ui.button} ${ui.iconOnly}`} aria-label={`Remove: ${line.text}`} onClick={remove}>
        <Trash2 aria-hidden strokeWidth={1.75} />
      </button>
    </li>
  );
}

function AddLine({ section }: { section: Section }) {
  const [text, setText] = useState<string | null>(null);
  // After adding or cancelling, the keyboard is back on this button.
  const [used, setUsed] = useState(false);
  if (text === null) {
    return (
      <button type="button" className={`${ui.button} ${ui.iconOnly} ${styles.addLine}`} autoFocus={used} onClick={() => { setText(""); setUsed(true); }} aria-label={`Add a line to ${SECTION_TITLE[section]}`} title="Add a line">
        <Plus aria-hidden strokeWidth={1.75} />
      </button>
    );
  }
  const add = () => {
    if (text.trim()) {
      const line = { id: `added-${crypto.randomUUID()}`, section, text: text.trim() };
      updateDraft((draft) => ({ ...draft, added: [...draft.added, line] }));
    }
    setText(null);
  };
  return (
    <form
      className={`${styles.row} ${styles.addForm}`}
      onSubmit={(event) => {
        event.preventDefault();
        add();
      }}
      onKeyDown={(event) => event.key === "Escape" && setText(null)}
    >
      <input className={ui.field} value={text} maxLength={1000} autoFocus aria-label={`New line for ${SECTION_TITLE[section]}`} onChange={(event) => setText(event.target.value)} />
      <button type="submit" className={`${ui.button} ${ui.secondary}`}>Add line</button>
      <button type="button" className={`${ui.button} ${ui.quiet}`} onClick={() => setText(null)}>Cancel</button>
    </form>
  );
}

/** `saved` is null when this site cannot store projects. */
export function BriefView({ draft, review, brief, saved }: { draft: Draft; review: Review; brief: BriefSection[]; saved: Saved | null }) {
  const checklist = checklistLines(brief);
  const left = review.questions.length;
  // Points that are in no question and not in the brief. They are shown, so nothing disappears without a word.
  const leftOut = review.unclear.filter(
    (point) =>
      !review.loose.includes(point) &&
      (point.reason === "not-agreed" || !review.open.some((decision) => decision.id === point.topic && isAbout(decision, point.quote))),
  );
  return (
    <main className={`${styles.main} ${styles.stack} ${styles.work}`}>
      <div className={`${styles.row} ${styles.between}`}>
        <div className={styles.intro}>
          <h1 id="view-title" tabIndex={-1}>Your brief</h1>
          <p>{left === 0 ? "Nothing is left to ask. Send it with your price." : "Fill in what is missing, then send it with your price."}</p>
        </div>
        <div className={styles.row}>
          {saved && <SaveButton draft={draft} saved={saved} />}
          <button type="button" className={`${ui.button} ${ui.secondary}`} title="Choose “Save as PDF” as the printer in the window that opens" onClick={() => printBrief(draft.name)}>
            <FileDown aria-hidden strokeWidth={1.75} /> Save as PDF
          </button>
          <CopyButton kind="primary" label="Copy brief" text={briefAsText(brief, draft.name)} />
        </div>
      </div>
      <div className={`${styles.columns} ${styles.columnsBrief}`}>
        <div className={styles.source}>
          <Card title="Project brief">
            <div className={`${styles.section} ${styles.name}`}>
              <label htmlFor="project-name">Project name</label>
              <input
                id="project-name"
                className={ui.field}
                value={draft.name}
                maxLength={80}
                autoComplete="off"
                placeholder="Optional"
                onChange={(event) => {
                  const name = event.target.value;
                  updateDraft((current) => ({ ...current, name }));
                }}
              />
            </div>
            {brief.map(({ section, lines, open }) => (
              <section key={section} className={styles.section}>
                <h3>{SECTION_TITLE[section]}</h3>
                {lines.length > 0 && <ul>{lines.map((line) => <Line key={line.id} line={line} section={section} />)}</ul>}
                {lines.length === 0 && open.length > 0 && <p className={styles.waiting}>To be confirmed</p>}
                {/* While the heading itself is the open question, a line here can only be its answer, and the box takes that. */}
                {!review.open.some(({ label }) => label === SECTION_TITLE[section]) && <AddLine section={section} />}
              </section>
            ))}
          </Card>
        </div>
        <div className={styles.side}>
          {left > 0 && (
            <div className={styles.ask}>
              <Card title="Still to confirm" count={left}>
                <ul className={styles.questions}>
                  {review.questions.map((question) => (
                    <li key={question.id} className={styles.missing}>
                      <span>{questionName(review, question)}</span>
                      <AnswerBox id={question.id} label={questionName(review, question)} placeholder="To be confirmed" draft={draft} review={review} />
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          )}
          {checklist.length > 0 && (
            <details className={styles.leftOut}>
              <summary>Deliverables checklist: {checklist.length}</summary>
              <ul className={styles.checks}>{checklist.map((line) => <li key={line.id}>{line.text}</li>)}</ul>
              <CopyButton label="Copy checklist" text={checklistAsText(brief)} />
            </details>
          )}
          {(leftOut.length > 0 || review.droppedCount > 0) && (
            <details className={styles.leftOut}>
              <summary>Left out: {leftOut.length + review.droppedCount}</summary>
              {leftOut.length > 0 && (
                <>
                  <p className={ui.help}>We were not sure that these belong to the project. Add one if it does.</p>
                  <ul>
                    {leftOut.map((point) => (
                      <li key={point.id} className={styles.open}>
                        <span>{`\u201c${point.quote}\u201d`}</span>
                        <button type="button" className={`${ui.button} ${ui.quiet}`} aria-label={`Add to the brief: ${point.quote}`} onClick={() => {
                          updateDraft((current) => confirmPoint(current, review, point.id));
                          announce("Added to the brief");
                        }}>Add to the brief</button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {review.droppedCount > 0 && (
                <p className={ui.help}>
                  {review.droppedCount === 1 ? "One point of the AI is" : `${review.droppedCount} points of the AI are`} not in the message, so {review.droppedCount === 1 ? "it is" : "they are"} not used.
                </p>
              )}
            </details>
          )}
        </div>
      </div>
    </main>
  );
}
