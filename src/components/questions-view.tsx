"use client";

import { ArrowRight, Info, Sparkles, TriangleAlert, Undo2 } from "lucide-react";
import * as m from "motion/react-m";
import { useRef, useState, type FormEvent } from "react";
import { answerQuestion, clearSpans, confirmPoint, questionsAsText, TOP_QUESTIONS, withWording, type Draft } from "@/lib/draft";
import { isAbout, PROJECT_TYPE_LABEL, PROJECT_TYPES, type ProjectType } from "@/lib/rules/decisions";
import type { Question, Review, UnclearPoint } from "@/lib/rules/review";
import { announce } from "./announce";
import { requestWording } from "./api";
import { updateDraft } from "./draft-store";
import { RequestCard } from "./request-card";
import { Card, CopyButton } from "./ui";
import ui from "./ui.module.css";
import styles from "./workspace.module.css";

const quoted = (text: string) => `\u201c${text}\u201d`;

/** The box for the answer to one open question, on this screen and in the brief. Saving closes the question and writes the line. */
export function AnswerBox({ id, label, placeholder, draft, review }: { id: string; label: string; placeholder: string; draft: Draft; review: Review }) {
  const input = useRef<HTMLInputElement>(null);

  function save() {
    const box = input.current;
    const text = box?.value.trim();
    if (!box || !text) return;
    // Emptied first, so leaving the box does not save the same answer again.
    box.value = "";
    updateDraft((current) => (current.message === draft.message ? answerQuestion(current, review, id, text) : current));
    announce(`Added to the brief: ${text}`);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!input.current!.value.trim()) return input.current!.focus();
    const boxes = [...document.querySelectorAll<HTMLInputElement>("[data-answer]")];
    const next = boxes[boxes.indexOf(input.current!) + 1];
    save();
    next?.focus();
  }
  return (
    <form className={styles.answer} onSubmit={submit}>
      <input
        ref={input}
        className={ui.field}
        maxLength={300}
        autoComplete="off"
        enterKeyHint="next"
        data-answer
        placeholder={placeholder}
        aria-label={`Answer: ${label}`}
        // Leaving the box saves too, so an answer is never lost on the way to the brief. It waits a moment, because the
        // row goes away and a click below it would miss. A switch to the chat window keeps the box active and saves nothing.
        onBlur={(event) => {
          const box = event.currentTarget;
          setTimeout(() => {
            if (document.activeElement === box || !box.value.trim()) return;
            input.current = box;
            save();
          }, 200);
        }}
      />
      <button type="submit" className={`${ui.button} ${ui.secondary}`}>Save</button>
    </form>
  );
}

/** One question with the box for its answer. A saved answer goes into the brief. */
function Ask({ number, question, draft, review }: { number: number; question: Question; draft: Draft; review: Review }) {
  const isHere = (point: UnclearPoint) =>
    point.id === question.id || review.open.some((decision) => decision.id === question.id && decision.id === point.topic && isAbout(decision, point.quote));
  // Points that no rule doubts: the user took them out, or the second check did not run. The user can settle these with one press.
  const doubted = review.unclear.filter((point) => (point.reason === "user" || point.reason === "unchecked") && isHere(point));
  const said = review.mentions.find(({ decision }) => decision.id === question.id)?.quote ?? doubted[0]?.quote;

  return (
    <m.li layout="position" className={styles.question} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <div>
        <span className={styles.number}>{number}.</span>
        <p className={styles.title}>{question.text}</p>
        {said && !question.text.includes(said) && <p className={ui.help}>They wrote: {quoted(said)}</p>}
        {doubted.length === 1 && (
          <button
            type="button"
            className={`${ui.button} ${ui.quiet}`}
            aria-label={`This is clear: ${doubted[0]!.text}`}
            onClick={() => updateDraft((current) => confirmPoint(current, review, doubted[0]!.id))}
          >
            This is clear
          </button>
        )}
      </div>
      <AnswerBox id={question.id} label={question.text} placeholder="Their answer" draft={draft} review={review} />
    </m.li>
  );
}

export function QuestionsView({ draft, review, aiOn, onRetry }: {
  draft: Draft;
  review: Review;
  aiOn: boolean;
  onRetry: (() => void) | null;
}) {
  const [showAll, setShowAll] = useState(false);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const all = withWording(review.questions, draft);
  const reworded = review.questions.some((question) => draft.wording[question.text] !== undefined);
  const shown = showAll ? all : all.slice(0, TOP_QUESTIONS);
  const unchecked = review.unclear.filter((point) => point.reason === "unchecked").length;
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

  return (
    <main className={`${styles.main} ${styles.stack} ${styles.work}`}>
      <div className={`${styles.row} ${styles.between}`}>
        <div className={styles.intro}>
          <h1 id="view-title" tabIndex={-1}>Ask your client</h1>
          <p>
            {all.length === 0
              ? "Everything is answered. You know what to price."
              : `${all.length === 1 ? "One thing is" : `${all.length} things are`} not clear yet. Ask before you give a price.`}
          </p>
        </div>
        <div className={styles.kind}>
          <label htmlFor="type">Questions for</label>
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
          <div>{draft.aiNote} Only the basic check ran. It knows what to ask, but it cannot tell what is already clear.</div>
          {onRetry && <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={onRetry}>Try the AI again</button>}
        </div>
      )}
      {unchecked > 0 && (
        <div className={ui.notice}>
          <Info aria-hidden strokeWidth={1.75} />
          <div>
            {draft.aiNote} The second check did not finish, so {unchecked === 1 ? "one point is" : `${unchecked} points are`} still a question. Decide yourself, or try again. Your answers stay.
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
          <RequestCard message={draft.message} clear={clearSpans(draft.message, review)} />
        </div>

        <div className={styles.ask}>
          <Card
            title={all.length === 0 ? "Questions" : "Questions to send to your client"}
            action={all.length > 0 && <CopyButton kind="primary" label={shown.length === 1 ? "Copy question" : `Copy ${shown.length} questions`} text={questionsAsText(shown)} />}
          >
            {all.length === 0 ? (
              <p className={styles.empty}>Nothing is left to ask.</p>
            ) : (
              <ol className={styles.questions}>
                {shown.map((question, index) => <Ask key={question.id} number={index + 1} question={question} draft={draft} review={review} />)}
              </ol>
            )}
            <div className={`${styles.row} ${styles.sub}`}>
              {all.length > TOP_QUESTIONS && (
                <button type="button" className={`${ui.button} ${ui.secondary}`} aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
                  {showAll ? "Show fewer" : `Show ${all.length - shown.length} more`}
                </button>
              )}
              {aiOn && all.length > 0 && (reworded ? (
                <button type="button" className={`${ui.button} ${ui.quiet}`} onClick={() => updateDraft((current) => ({ ...current, wording: {} }))}>
                  <Undo2 aria-hidden strokeWidth={1.75} /> Back to the standard words
                </button>
              ) : (
                <button type="button" className={`${ui.button} ${ui.quiet}`} disabled={working} onClick={reword}>
                  <Sparkles aria-hidden strokeWidth={1.75} /> {working ? "Rewording the questions" : "Fit the words to this project"}
                </button>
              ))}
              <a className={`${ui.button} ${all.length > 0 ? ui.secondary : ui.primary} ${styles.next}`} href="#brief">Open the brief <ArrowRight aria-hidden strokeWidth={1.75} /></a>
              {problem && <p className={ui.error} role="alert">{problem} The questions still work.</p>}
            </div>
          </Card>
        </div>
      </div>
    </main>
  );
}
