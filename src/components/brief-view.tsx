"use client";

import { ArrowRight, CircleDashed, FileDown, FileText, Gauge, ListChecks, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  briefAsText, checklistAsText, checklistLines, editLine, openText, SECTION_TITLE, withWording,
  type BriefLine, type BriefSection, type Draft, type Section,
} from "@/lib/draft";
import type { Review } from "@/lib/rules/review";
import { announce } from "./announce";
import { Answer, answerTo } from "./answer";
import { updateDraft, type Saved } from "./draft-store";
import { printBrief } from "./print-sheet";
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
    announce(line.quote ? "Removed from the brief. You can find it under Unclear in the review." : "Removed from the brief");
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
      {(source || line.quote) && (
        <p className={ui.help}>
          {source} {line.quote && <>Client: {"\u201c"}{line.quote}{"\u201d"}</>}
        </p>
      )}
    </li>
  );
}

function AddLine({ section }: { section: Section }) {
  const [text, setText] = useState<string | null>(null);
  // After adding or cancelling, the keyboard is back on this button.
  const [used, setUsed] = useState(false);
  if (text === null) {
    return (
      <button type="button" className={`${ui.button} ${ui.quiet}`} autoFocus={used} onClick={() => { setText(""); setUsed(true); }} aria-label={`Add a line to ${SECTION_TITLE[section]}`}>
        <Plus aria-hidden strokeWidth={1.75} /> Add a line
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
      className={styles.row}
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

/** How much of the checklist is settled, as a ring. The words beside it say the same. */
function Settled({ progress: { settled, total } }: { progress: Review["progress"] }) {
  const left = total - settled;
  return (
    <div className={styles.settled}>
      <svg viewBox="0 0 64 64" className={styles.ring} aria-hidden>
        <circle cx="32" cy="32" r="27" pathLength={total} />
        {settled > 0 && <circle cx="32" cy="32" r="27" pathLength={total} strokeDasharray={`${settled} ${total}`} />}
        <text x="32" y="32">{settled}/{total}</text>
      </svg>
      <p>
        <strong>{left === 0 ? "Every checklist decision is settled" : `${left} ${left === 1 ? "decision is" : "decisions are"} still open`}</strong>
        <span className={ui.help}>{left === 0 ? "Read the brief once more before you quote." : "Add the answers you know, or ask the client."}</span>
      </p>
    </div>
  );
}

/** `saved` is null when this site cannot store projects. */
export function BriefView({ draft, review, brief, saved }: { draft: Draft; review: Review; brief: BriefSection[]; saved: Saved | null }) {
  const checklist = checklistLines(brief);
  const questions = withWording(review.questions, draft);
  return (
    <main className={`${styles.main} ${styles.stack}`}>
      <div className={`${styles.row} ${styles.between}`}>
        <h1 id="view-title" tabIndex={-1}>Brief</h1>
        <div className={styles.row}>
          {saved && <SaveButton draft={draft} saved={saved} />}
          <button type="button" className={`${ui.button} ${ui.secondary}`} aria-describedby="pdf-help" onClick={() => printBrief(draft.name)}>
            <FileDown aria-hidden strokeWidth={1.75} /> Save as PDF
          </button>
          <CopyButton kind="primary" label="Copy brief" text={briefAsText(brief, draft.name)} />
        </div>
      </div>
      <div className={`${styles.columns} ${styles.columnsBrief}`}>
        <Card icon={FileText} title="Project brief">
          <div className={styles.name}>
            <label className={ui.help} htmlFor="project-name">Project name, optional</label>
            <input
              id="project-name"
              className={ui.field}
              value={draft.name}
              maxLength={80}
              autoComplete="off"
              placeholder="Untitled project"
              onChange={(event) => {
                const name = event.target.value;
                updateDraft((current) => ({ ...current, name }));
              }}
            />
          </div>
          {brief.map(({ section, lines, open }) => (
            <section key={section} className={styles.section}>
              <h3>{SECTION_TITLE[section]}</h3>
              <div>
                <ul>
                  {lines.map((line) => <Line key={line.id} line={line} section={section} />)}
                  {open.map(({ id, label }) => (
                    <li key={id} className={styles.open}>
                      <CircleDashed aria-hidden strokeWidth={1.75} /> <span>{openText(label)}</span>
                      <Answer label={label || SECTION_TITLE[section]} save={answerTo(review, id)} />
                    </li>
                  ))}
                </ul>
                <AddLine section={section} />
              </div>
            </section>
          ))}
        </Card>
        <div className={`${styles.sticky} ${styles.stack}`}>
          <Card icon={Gauge} title="Ready to quote?">
            <Settled progress={review.progress} />
            {questions.length > 0 && (
              <>
                <h3 className={styles.sub}>Ask first</h3>
                <ol className={styles.asks}>
                  {questions.slice(0, 3).map((question) => <li key={question.id}>{question.text}</li>)}
                </ol>
                <a className={`${ui.button} ${ui.secondary}`} href="#questions">
                  {questions.length === 1 ? "Open the question" : `See all ${questions.length} questions`} <ArrowRight aria-hidden strokeWidth={1.75} />
                </a>
              </>
            )}
          </Card>
          <Card icon={ListChecks} title="Deliverables checklist" count={checklist.length}>
            {checklist.length === 0 ? (
              <p className={styles.empty}>The checklist fills itself from “{SECTION_TITLE.deliver}” and “{SECTION_TITLE.features}”. Confirm a point or add a line there.</p>
            ) : (
              <>
                <ul className={styles.checks}>{checklist.map((line) => <li key={line.id}>{line.text}</li>)}</ul>
                <CopyButton label="Copy checklist" text={checklistAsText(brief)} />
              </>
            )}
          </Card>
          <p id="pdf-help" className={ui.help}>For a PDF, choose “Save as PDF” as the printer in the window that opens.</p>
        </div>
      </div>
    </main>
  );
}
