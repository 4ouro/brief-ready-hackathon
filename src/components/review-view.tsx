"use client";

import { ArrowRight, Ban, Check, ChevronDown, CircleDashed, CircleHelp, Info, Lightbulb, TriangleAlert, Undo2, UserRound, X, type LucideIcon } from "lucide-react";
import * as m from "motion/react-m";
import { useState, type ReactNode } from "react";
import { answerDecision, capitalise, confirmPoint, editLine, questionsAsText, TOP_QUESTIONS, withWording, type Draft } from "@/lib/draft";
import { DECISIONS, PROJECT_TYPE_LABEL, PROJECT_TYPES, type ProjectType } from "@/lib/rules/decisions";
import type { Review, UnclearPoint } from "@/lib/rules/review";
import type { Span } from "@/lib/rules/text";
import { announce } from "./announce";
import { Answer, answerTo } from "./answer";
import { updateDraft } from "./draft-store";
import { RequestCard } from "./request-card";
import { Card, CopyButton } from "./ui";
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

type Group = "unclear" | "missing" | "confirmed";
const GROUPS: { group: Group; title: string; hint: string; icon: LucideIcon; tone: "ok" | "warn" | "bad" }[] = [
  { group: "unclear", title: "Unclear", hint: "Needs a closer look", icon: CircleHelp, tone: "warn" },
  { group: "missing", title: "Missing", hint: "Nobody has decided this", icon: CircleDashed, tone: "bad" },
  { group: "confirmed", title: "Confirmed", hint: "In the client's own words", icon: Check, tone: "ok" },
];

/** The three counts. Pressing one shows only that group, and pressing it again shows everything. */
function Summary({ counts, only, onChange, progress, children }: {
  counts: Record<Group, number>;
  only: Group | null;
  onChange: (group: Group | null) => void;
  progress: Review["progress"];
  children: ReactNode;
}) {
  return (
    <div className={styles.summary}>
      <div className={styles.tiles} role="group" aria-label="Show one group">
        {GROUPS.map(({ group, title, hint, icon: Icon, tone }) => (
          <button key={group} type="button" className={styles.tile} aria-pressed={only === group} onClick={() => onChange(only === group ? null : group)}>
            <span className={`${styles.badge} ${styles[tone]}`}><Icon aria-hidden strokeWidth={2} /></span>
            <span className={styles.tileText}>
              <span className={styles.tileTitle}>{title}</span>
              <span className={styles.tileHint}>{hint}</span>
            </span>
            <m.span key={counts[group]} className={styles.tileCount} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>{counts[group]}</m.span>
          </button>
        ))}
      </div>
      <div className={styles.progress}>
        <span id="progress-label">{progress.settled} of {progress.total} checklist decisions settled</span>
        <div className={styles.track} role="progressbar" aria-labelledby="progress-label" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.settled}>
          <m.div className={styles.fill} initial={{ scaleX: 0 }} animate={{ scaleX: progress.settled / progress.total }} transition={{ duration: 0.5 }} />
        </div>
        <div className={styles.row}>{children}</div>
      </div>
    </div>
  );
}

/** One row. A row that changes group glides to its new place. With a span it is a button that shows the client's words in the message. */
function Row({ id, icon: Icon, tone, title, quote, note, guess, selected, onSelect, action }: {
  id: string;
  icon: LucideIcon;
  tone: "ok" | "warn" | "bad" | "muted";
  title: string;
  quote?: string;
  note?: string;
  /** What people often assume here. The client did not say it. */
  guess?: string;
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
      {guess && (
        <span className={styles.guess}>
          <Lightbulb aria-hidden strokeWidth={1.75} />
          <span><strong>Usual guess, not said by the client:</strong> {guess}</span>
        </span>
      )}
    </>
  );
  return (
    <m.li layout="position" layoutId={id} className={styles.item} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      {onSelect ? (
        <button type="button" id={id} className={styles.point} aria-pressed={selected} onClick={onSelect}>{content}</button>
      ) : (
        <div className={styles.point}>{content}</div>
      )}
      {action && <div className={styles.itemActions}>{action}</div>}
    </m.li>
  );
}

function RowButton({ children, onClick, label, autoFocus }: { children: string; onClick: () => void; label: string; autoFocus?: boolean }) {
  return (
    <button type="button" className={`${ui.button} ${ui.quiet} ${styles.itemAction}`} autoFocus={autoFocus} onClick={onClick} aria-label={label}>
      {children}
    </button>
  );
}

/** For what is already right: the action is there, but it does not ask for attention. */
function UndoButton({ label, hint, onClick }: { label: string; hint: string; onClick: () => void }) {
  return (
    <button type="button" className={`${ui.button} ${ui.iconOnly} ${styles.itemAction}`} aria-label={label} title={hint} onClick={onClick}>
      <Undo2 aria-hidden strokeWidth={1.75} />
    </button>
  );
}

export function ReviewView({ draft, review, onRetry }: { draft: Draft; review: Review; onRetry: (() => void) | null }) {
  const [selected, setSelected] = useState<{ id: string; span: Span } | null>(null);
  const select = (id: string, span: Span) => ({
    id,
    selected: selected?.id === id,
    onSelect: () => setSelected(selected?.id === id ? null : { id, span }),
  });
  const [only, setOnly] = useState<Group | null>(null);
  const shows = (group: Group) => only === null || only === group;
  // On phones the confirmed points are folded, because nothing there needs the user.
  const [unfolded, setUnfolded] = useState(false);
  const folded = !unfolded && only !== "confirmed";
  const questions = withWording(review.questions, draft).slice(0, TOP_QUESTIONS);
  const answers = DECISIONS.filter((decision) => draft.answers[decision.id]);
  const unchecked = review.unclear.filter((point) => point.reason === "unchecked").length;
  const confirmedCount = review.confirmed.length + answers.length;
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

      <Summary
        counts={{ unclear: unclearCount, missing: review.missing.length, confirmed: confirmedCount }}
        only={only}
        onChange={setOnly}
        progress={review.progress}
      >
        {questions.length > 0 && <CopyButton label={questions.length === 1 ? "Copy question" : `Copy ${questions.length} questions`} text={questionsAsText(questions)} />}
        <a className={`${ui.button} ${ui.primary}`} href="#brief">Open the brief <ArrowRight aria-hidden strokeWidth={1.75} /></a>
      </Summary>

      <div className={`${styles.columns} ${styles.columnsReview} ${only ? styles.oneGroup : ""}`}>
        <div className={styles.sticky}>
          <RequestCard
            message={draft.message}
            vague={review.vagueWords.flatMap((word) => word.spans).sort((a, b) => a.start - b.start)}
            selected={selected?.span}
            onBack={() => document.getElementById(selected!.id)?.focus()}
          />
        </div>

        {only !== "confirmed" && <div className={styles.stack}>
          {shows("unclear") && (<Card icon={CircleHelp} title="Unclear" count={unclearCount}>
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
                    action={
                      <>
                        <RowButton
                          label={`Mark as confirmed: ${point.text}`}
                          onClick={() => {
                            updateDraft((current) => confirmPoint(current, review, point.id));
                            announce(`Marked as confirmed: ${point.text}`);
                          }}
                        >
                          Mark confirmed
                        </RowButton>
                        <Answer label={point.text} save={answerTo(review, point.id)} />
                      </>
                    }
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
                    action={<Answer label={decision.label} save={answerTo(review, decision.id)} />}
                  />
                ))}
              </ul>
            )}
            {review.vagueWords.length > 0 && (
              <>
                <h3 className={review.unclear.length + review.mentions.length > 0 ? styles.sub : styles.lead}>Vague words</h3>
                <ul className={styles.chips}>
                  {review.vagueWords.map(({ word, spans }) => {
                    const { id, selected: on, onSelect } = select(`word-${word.replaceAll(" ", "-")}`, spans[0]!);
                    return (
                      <m.li key={word} layout="position" className={styles.chip} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                        <button type="button" id={id} aria-pressed={on} onClick={onSelect}>
                          {quoted(word)}{spans.length > 1 && <span className={styles.times}> {spans.length} times</span>}
                        </button>
                        <button
                          type="button"
                          aria-label={`Mark "${word}" as clear`}
                          title="This is clear to me"
                          onClick={() => {
                            updateDraft((current) => ({ ...current, clearWords: [...current.clearWords, word] }));
                            setSelected(null);
                          }}
                        >
                          <X aria-hidden strokeWidth={1.75} />
                        </button>
                      </m.li>
                    );
                  })}
                </ul>
                <p className={ui.help}>Press a word to find it in the message. Remove it when you know what the client means.</p>
              </>
            )}
            {draft.clearWords.length > 0 && (
              <button
                type="button"
                className={`${ui.button} ${ui.quiet}`}
                onClick={() => updateDraft((current) => ({ ...current, clearWords: [] }))}
              >
                <Undo2 aria-hidden strokeWidth={1.75} /> Bring back {draft.clearWords.length === 1 ? "the removed word" : `${draft.clearWords.length} removed words`}
              </button>
            )}
          </Card>)}

          {shows("missing") && (<Card icon={CircleDashed} title="Missing" count={review.missing.length}>
            {review.missing.length === 0 ? (
              <p className={styles.empty}>The message touches every item on our checklist.</p>
            ) : (
              <ul className={styles.list}>
                {review.missing.map((decision) => (
                  <Row key={decision.id} id={`missing-${decision.id}`} icon={CircleDashed} tone="bad" title={decision.label} guess={decision.quietGuess} action={<Answer label={decision.label} save={answerTo(review, decision.id)} />} />
                ))}
              </ul>
            )}
          </Card>)}

        </div>}

        {shows("confirmed") && <div className={styles.stack}>
          <Card icon={Check} title="Confirmed" count={confirmedCount}>
            {confirmedCount > 0 && folded && (
              <button type="button" className={`${ui.button} ${ui.secondary} ${styles.unfold}`} onClick={() => setUnfolded(true)}>
                <ChevronDown aria-hidden strokeWidth={1.75} /> Show {confirmedCount === 1 ? "the confirmed point" : `${confirmedCount} confirmed points`}
              </button>
            )}
            {confirmedCount === 0 ? (
              <p className={styles.empty}>
                Nothing is confirmed yet. {draft.extraction ? "Mark a point as confirmed, or add an answer you already know." : "Add any answer you already know."}
              </p>
            ) : (
              <ul className={`${styles.list} ${folded ? styles.folded : ""}`}>
                {review.confirmed.map((point) => (
                  <Row
                    key={point.id}
                    {...select(point.id, point.span)}
                    icon={point.excluded ? Ban : Check}
                    tone={point.excluded ? "muted" : "ok"}
                    title={point.excluded ? `Not included: ${draft.edits[point.id] ?? point.text}` : draft.edits[point.id] ?? capitalise(point.text)}
                    quote={point.quote}
                    note={draft.edits[point.id] !== undefined ? "In your words." : point.labelledByUser ? "Confirmed by you." : undefined}
                    action={<UndoButton label={`Mark as unclear: ${point.text}`} hint="Mark unclear" onClick={() => {
                      // The user's own words go too, so confirming again gives the client's point.
                      updateDraft((current) => editLine(current, point.id, ""));
                      announce(`Marked as unclear: ${point.text}`);
                    }} />}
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
                    action={<UndoButton label={`Remove answer for ${decision.label}`} hint="Remove answer" onClick={() => updateDraft((current) => answerDecision(current, decision.id, ""))} />}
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
        </div>}
      </div>
      {only && (
        <div className={styles.row}>
          <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={() => setOnly(null)}>Show all groups</button>
        </div>
      )}
    </main>
  );
}
