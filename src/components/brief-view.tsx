"use client";

import { CircleDashed, FileText, ListChecks, Plus, Square, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  briefAsText, buildBrief, checklistAsText, checklistLines, editLine, SECTION_TITLE,
  type BriefLine, type Draft, type Section,
} from "@/lib/draft";
import type { Review } from "@/lib/rules/review";
import { updateDraft } from "./draft-store";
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
  const remove = () => updateDraft((draft) => editLine(draft, line.id, ""));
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

export function BriefView({ draft, review }: { draft: Draft; review: Review }) {
  const brief = buildBrief(review, draft);
  const checklist = checklistLines(brief);
  return (
    <main className={`${styles.main} ${styles.stack}`}>
      <div className={`${styles.row} ${styles.between}`}>
        <h1 id="view-title" tabIndex={-1}>Brief</h1>
        <CopyButton kind="primary" label="Copy brief" text={briefAsText(brief)} />
      </div>
      <div className={`${styles.columns} ${styles.columnsBrief}`}>
        <Card icon={FileText} title="Project brief">
          {brief.map(({ section, lines, open }) => (
            <section key={section} className={styles.section}>
              <h3>{SECTION_TITLE[section]}</h3>
              <ul>
                {lines.map((line) => <Line key={line.id} line={line} section={section} />)}
                {open.map((decision) => (
                  <li key={decision.id} className={styles.open}>
                    <CircleDashed aria-hidden strokeWidth={1.75} /> {decision.label}: To be confirmed
                  </li>
                ))}
              </ul>
              <AddLine section={section} />
            </section>
          ))}
        </Card>
        <div className={styles.sticky}>
          <Card icon={ListChecks} title="Deliverables checklist" count={checklist.length}>
            {checklist.length === 0 ? (
              <p className={styles.empty}>The checklist fills itself from “{SECTION_TITLE.deliver}” and “{SECTION_TITLE.features}”. Confirm a point or add a line there.</p>
            ) : (
              <>
                <ul className={styles.lead}>
                  {checklist.map((line) => (
                    <li key={line.id} className={styles.check}><Square aria-hidden strokeWidth={1.75} /> {line.text}</li>
                  ))}
                </ul>
                <CopyButton label="Copy checklist" text={checklistAsText(brief)} />
              </>
            )}
          </Card>
        </div>
      </div>
    </main>
  );
}
