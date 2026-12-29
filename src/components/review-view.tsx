"use client";

import { Ban, Check, CircleDashed, CircleHelp, Info, Lightbulb, TriangleAlert, UserRound, type LucideIcon } from "lucide-react";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { answerDecision, capitalise, type Draft } from "@/lib/draft";
import { DECISIONS, PROJECT_TYPE_LABEL, PROJECT_TYPES, type Decision, type ProjectType } from "@/lib/rules/decisions";
import type { Review, UnclearPoint } from "@/lib/rules/review";
import type { Span } from "@/lib/rules/text";
import { announce } from "./announce";
import { updateDraft } from "./draft-store";
import { RequestCard } from "./request-card";
import { Card } from "./ui";
import ui from "./ui.module.css";
import styles from "./workspace.module.css";

const REASON: Record<UnclearPoint["reason"], string> = {
  vague: "This uses a vague word that can mean different things.",
  negative: "The client's words say no to something. Check what they mean.",
  "not-sure": "The client is unsure about this, or does not have it yet.",
  "unproven-detail": "A detail in this point is not in the client's words.",
  conflict: "The message gives two different answers. Confirm the right one, or ask.",
  changed: "The client seems to change or take this back later in the message.",
  "not-agreed": "This may not be something the client asks for in this project.",
  unchecked: "The second check did not run for this point. Read the client's words and decide.",
  user: "You marked this as unclear.",
};

const quoted = (text: string) => `\u201c${text}\u201d`;

/** One row. With a span it is a button that shows the client's words in the message. */
function Row({ id, icon: Icon, tone, title, quote, note, selected, onSelect, action }: {
  id: string;
  icon: LucideIcon;
  tone: "ok" | "warn" | "bad" | "muted";
  title: string;
  quote?: string;
  note?: string;
  selected?: boolean;
  onSelect?: () => void;
  action?: ReactNode;
}) {
  const content = (
    <>
      <Icon aria-hidden strokeWidth={1.75} className={styles[tone]} />
      <span className={styles.title}>{title}</span>
      {quote && <span className={styles.quote}>{quoted(quote)}</span>}
      {note && <span className={styles.reason}>{note}</span>}
    </>
  );
  return (
    <li className={styles.item}>
      {onSelect ? (
        <button type="button" id={id} className={styles.point} aria-pressed={selected} onClick={onSelect}>{content}</button>
      ) : (
        <div className={styles.point}>{content}</div>
      )}
      {action}
    </li>
  );
}

function RowButton({ children, onClick, label, autoFocus }: { children: string; onClick: () => void; label: string; autoFocus?: boolean }) {
  return (
    <button type="button" className={`${ui.button} ${ui.quiet} ${styles.itemAction}`} autoFocus={autoFocus} onClick={onClick} aria-label={label}>
      {children}
    </button>
  );
}

/** Lets the user write down an answer they already know. */
function Answer({ decision }: { decision: Decision }) {
  const [open, setOpen] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const cancel = () => {
    setOpen(false);
    setCancelled(true);
  };
  const input = useRef<HTMLInputElement>(null);
  if (!open) {
    return (
      <RowButton autoFocus={cancelled} label={`Add answer for ${decision.label}`} onClick={() => setOpen(true)}>Add answer</RowButton>
    );
  }
  function save(event: FormEvent) {
    event.preventDefault();
    const text = input.current!.value.trim();
    if (!text) return input.current!.focus();
    updateDraft((draft) => answerDecision(draft, decision.id, text));
    announce(`${decision.label} added to the brief`);
  }
  return (
    <form className={styles.answer} onSubmit={save} onKeyDown={(event) => event.key === "Escape" && cancel()}>
      <label className={ui.help} htmlFor={`answer-${decision.id}`}>Your answer. It goes into the brief as added by you.</label>
      <input ref={input} id={`answer-${decision.id}`} className={ui.field} maxLength={300} autoComplete="off" autoFocus />
      <div className={styles.row}>
        <button type="submit" className={`${ui.button} ${ui.secondary}`}>Save answer</button>
        <button type="button" className={`${ui.button} ${ui.quiet}`} onClick={cancel}>Cancel</button>
      </div>
    </form>
  );
}

export function ReviewView({ draft, review, onRetry }: { draft: Draft; review: Review; onRetry: (() => void) | null }) {
  const [selected, setSelected] = useState<{ id: string; span: Span } | null>(null);
  const select = (id: string, span: Span) => ({
    id,
    selected: selected?.id === id,
    onSelect: () => setSelected(selected?.id === id ? null : { id, span }),
  });
  const setLabel = (id: string, label: "confirmed" | "unclear", text: string) => {
    updateDraft((current) => ({ ...current, labels: { ...current.labels, [id]: label } }));
    announce(`Marked as ${label}: ${text}`);
  };
  const answers = DECISIONS.filter((decision) => draft.answers[decision.id]);
  const unchecked = review.unclear.filter((point) => point.reason === "unchecked").length;
  const unclearCount = review.unclear.length + review.mentions.length + review.vagueWords.length;

  return (
    <main className={`${styles.main} ${styles.stack}`}>
      <div className={`${styles.row} ${styles.between}`}>
        <h1 id="view-title" tabIndex={-1}>Review</h1>
        <div className={styles.row}>
          <label htmlFor="type">Project type</label>
          <select
            id="type"
            className={`${ui.field} ${styles.select}`}
            value={review.type}
            onChange={(event) => {
              const type = event.target.value as ProjectType;
              updateDraft((current) => ({ ...current, type }));
            }}
          >
            {PROJECT_TYPES.map((type) => <option key={type} value={type}>{PROJECT_TYPE_LABEL[type]}</option>)}
          </select>
        </div>
      </div>

      {draft.aiNote && !draft.extraction && (
        <div className={ui.notice}>
          <Info aria-hidden strokeWidth={1.75} />
          <div>
            {draft.aiNote} Only the basic check ran. It finds vague words and missing details, but it does not confirm anything.
          </div>
          {onRetry && <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={onRetry}>Try the AI again</button>}
        </div>
      )}
      {unchecked > 0 && (
        <div className={ui.notice}>
          <Info aria-hidden strokeWidth={1.75} />
          <div>
            {draft.aiNote} The second check did not finish, so {unchecked === 1 ? "one point is" : `${unchecked} points are`} not confirmed. Decide yourself, or try again.
            A new try replaces the points and your changes to them. Answers and lines you added stay.
          </div>
          {onRetry && <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={onRetry}>Try the AI again</button>}
        </div>
      )}
      {!review.isProjectRequest && (
        <div className={ui.notice}>
          <TriangleAlert aria-hidden strokeWidth={1.75} />
          <div>This does not look like a request for work. Check that you pasted the right message.</div>
        </div>
      )}

      <div className={styles.columns}>
        <div className={styles.sticky}>
          <RequestCard
            message={draft.message}
            vague={review.vagueWords.flatMap((word) => word.spans).sort((a, b) => a.start - b.start)}
            selected={selected?.span}
            onBack={() => document.getElementById(selected!.id)?.focus()}
          />
        </div>

        <div className={styles.stack}>
          <Card icon={Check} title="Confirmed" count={review.confirmed.length + answers.length}>
            {review.confirmed.length + answers.length === 0 ? (
              <p className={styles.empty}>
                Nothing is confirmed yet. {draft.extraction ? "Mark a point below as confirmed, or add an answer you already know." : "Add any answer you already know below."}
              </p>
            ) : (
              <ul className={styles.list}>
                {review.confirmed.map((point) => (
                  <Row
                    key={point.id}
                    {...select(point.id, point.span)}
                    icon={point.excluded ? Ban : Check}
                    tone={point.excluded ? "muted" : "ok"}
                    title={point.excluded ? `Not included: ${point.text}` : capitalise(point.text)}
                    quote={point.quote}
                    note={point.labelledByUser ? "Confirmed by you." : undefined}
                    action={<RowButton label={`Mark as unclear: ${point.text}`} onClick={() => setLabel(point.id, "unclear", point.text)}>Mark unclear</RowButton>}
                  />
                ))}
                {answers.map((decision) => (
                  <Row
                    key={decision.id}
                    id={`answered-${decision.id}`}
                    icon={UserRound}
                    tone="muted"
                    title={`${decision.label}: ${draft.answers[decision.id]}`}
                    note="Added by you."
                    action={<RowButton label={`Remove answer for ${decision.label}`} onClick={() => updateDraft((current) => answerDecision(current, decision.id, ""))}>Remove</RowButton>}
                  />
                ))}
              </ul>
            )}
            {review.droppedCount > 0 && (
              <p className={`${ui.help} ${styles.sub}`}>
                {review.droppedCount === 1 ? "One point was" : `${review.droppedCount} points were`} left out, because the message does not prove {review.droppedCount === 1 ? "it" : "them"}.
              </p>
            )}
          </Card>

          <Card icon={CircleHelp} title="Unclear" count={unclearCount}>
            {unclearCount === 0 && <p className={styles.empty}>Nothing unclear was found.</p>}
            {review.unclear.length + review.mentions.length > 0 && (
              <ul className={styles.list}>
                {review.unclear.map((point) => (
                  <Row
                    key={point.id}
                    {...select(point.id, point.span)}
                    icon={CircleHelp}
                    tone="warn"
                    title={point.excluded ? `Not included: ${point.text}` : capitalise(point.text)}
                    quote={point.quote}
                    note={REASON[point.reason]}
                    action={<RowButton label={`Mark as confirmed: ${point.text}`} onClick={() => setLabel(point.id, "confirmed", point.text)}>Mark confirmed</RowButton>}
                  />
                ))}
                {review.mentions.map(({ decision, quote, span }) => (
                  <Row
                    key={decision.id}
                    {...select(`mention-${decision.id}`, span)}
                    icon={CircleHelp}
                    tone="warn"
                    title={decision.label}
                    quote={quote}
                    note="The message may answer this. Read it and decide."
                    action={<Answer decision={decision} />}
                  />
                ))}
              </ul>
            )}
            {review.vagueWords.length > 0 && (
              <>
                <h3 className={review.unclear.length + review.mentions.length > 0 ? styles.sub : styles.lead}>Vague words</h3>
                <ul className={styles.list}>
                  {review.vagueWords.map(({ word, spans }) => (
                    <Row
                      key={word}
                      {...select(`word-${word.replaceAll(" ", "-")}`, spans[0]!)}
                      icon={CircleHelp}
                      tone="warn"
                      title={quoted(word)}
                      note={spans.length > 1 ? `Used ${spans.length} times.` : undefined}
                      action={
                        <RowButton
                          label={`Mark "${word}" as clear`}
                          onClick={() => {
                            updateDraft((current) => ({ ...current, clearWords: [...current.clearWords, word] }));
                            setSelected(null);
                          }}
                        >
                          Mark clear
                        </RowButton>
                      }
                    />
                  ))}
                </ul>
              </>
            )}
          </Card>

          <Card icon={CircleDashed} title="Missing" count={review.missing.length}>
            {review.missing.length === 0 ? (
              <p className={styles.empty}>The message touches every item on our checklist.</p>
            ) : (
              <ul className={styles.list}>
                {review.missing.map((decision) => (
                  <Row key={decision.id} id={`missing-${decision.id}`} icon={CircleDashed} tone="bad" title={decision.label} action={<Answer decision={decision} />} />
                ))}
              </ul>
            )}
          </Card>

          {review.quietGuesses.length > 0 && (
            <Card icon={Lightbulb} title="Easy to assume by mistake">
              <p className={styles.lead}>The client did not say any of this. Ask before you count on it. These guesses never go into the brief.</p>
              <ul className={styles.list}>
                {review.quietGuesses.map(({ decision, guess }) => (
                  <Row key={decision.id} id={`guess-${decision.id}`} icon={TriangleAlert} tone="muted" title={guess} note={decision.label} />
                ))}
              </ul>
            </Card>
          )}
          <div>
            <a className={`${ui.button} ${ui.primary}`} href="#brief">Open the brief</a>
          </div>
        </div>
      </div>
    </main>
  );
}
