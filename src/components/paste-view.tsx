"use client";

import { Check, CircleAlert, CircleDashed, CircleHelp, EyeOff, Laptop, ListChecks, MessageSquareText, Send } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { MAX_MESSAGE_LENGTH, MIN_MESSAGE_LENGTH, type ExtractedPoint } from "@/lib/contract";
import { capitalise } from "@/lib/draft";
import { maskPrivate } from "@/lib/rules/mask";
import { buildReview } from "@/lib/rules/review";
import { readPending, type Kept } from "./draft-store";
import { KeptReviews } from "./kept-reviews";
import { Card } from "./ui";
import ui from "./ui.module.css";
import styles from "./workspace.module.css";

const EXAMPLE = `Hi! I run a small bakery and I need a modern website with 5 pages. It should be clean and easy to use, and people must be able to order cakes online. No blog please.

I will send the photos. I do not have a logo yet. We want to open the shop by 15 March, so ASAP is best.`;

/** What the AI finds in the example. The real rules turn it into the sample, so the sample always shows how the app works. */
const said = (topic: ExtractedPoint["topic"], text: string, quote: string): ExtractedPoint => ({ topic, stance: "included", text, quote, check: "agreed" });
const SAMPLE = buildReview(EXAMPLE, {
  isProjectRequest: true,
  projectType: "website",
  points: [said("feature", "people can order cakes online", "people must be able to order cakes online"), said("pages", "5 pages", "website with 5 pages")],
});

/** The three labels, explained before the user meets them, each with a sample from the example. */
const LABELS = [
  { icon: Check, tone: "ok", title: "Confirmed", text: "What the client said, in their own words", sample: SAMPLE.confirmed.map(({ text }) => capitalise(text)) },
  { icon: CircleHelp, tone: "warn", title: "Unclear", text: "Vague words, doubts and contradictions", sample: SAMPLE.vagueWords.slice(0, 3).map(({ word }) => `\u201c${word}\u201d`) },
  { icon: CircleDashed, tone: "bad", title: "Missing", text: "What nobody has decided yet", sample: SAMPLE.missing.slice(-3).map(({ label }) => label) },
] as const;

function problemWith(message: string): string | null {
  // The hidden parts count as they are sent.
  const length = maskPrivate(message).trim().length;
  if (length === 0) return "Paste your client's message first.";
  if (length < MIN_MESSAGE_LENGTH) return "This message is too short to review. Paste the whole message.";
  if (length > MAX_MESSAGE_LENGTH) {
    const over = length - MAX_MESSAGE_LENGTH;
    return `This message is ${over.toLocaleString("en")} ${over === 1 ? "character" : "characters"} too long. The limit is ${MAX_MESSAGE_LENGTH.toLocaleString("en")}.`;
  }
  return null;
}

export function PasteView({ aiOn, canSave, kept, startText, onReview }: {
  aiOn: boolean;
  canSave: boolean;
  kept: Kept[];
  startText: string;
  onReview: (message: string, useAi: boolean) => void;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [error, setError] = useState<string | null>(null);
  // Brings back the message after a reload in the middle of a review.
  useEffect(() => {
    if (!box.current!.value) box.current!.value = readPending() ?? "";
  }, []);

  function start(useAi: boolean) {
    const message = box.current!.value;
    const problem = problemWith(message);
    setError(problem);
    if (problem) box.current!.focus();
    else onReview(message, useAi);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    start(aiOn);
  }

  return (
    <main className={`${styles.main} ${styles.stack}`}>
      <div className={styles.intro}>
        <h1 className={styles.pasteTitle}>Know what your client really asked for</h1>
        <p>Paste their message. You will see what is confirmed, what is unclear and what is missing before you send a price.</p>
      </div>
      <div className={`${styles.columns} ${styles.columnsBrief}`}>
      <Card icon={MessageSquareText} title="Client message">
        <form className={styles.form} onSubmit={submit} noValidate>
          <div>
            <label className={ui.label} htmlFor="message">Paste one message or project post</label>
            {/* The browser keeps the text, so words typed before the page is ready are not lost. */}
            <textarea
              ref={box}
              id="message"
              className={`${ui.field} ${styles.message} ${error ? styles.invalid : ""}`}
              defaultValue={startText}
              onInput={() => setError(null)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "message-error message-help" : "message-help"}
            />
          </div>
          {error && (
            <p id="message-error" className={ui.error} role="alert">
              <CircleAlert aria-hidden strokeWidth={1.75} /> {error}
            </p>
          )}
          <div className={styles.row}>
            <button type="submit" className={`${ui.button} ${ui.primary}`}>Review message</button>
            {aiOn && (
              <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={() => start(false)}>Check without AI</button>
            )}
            <button
              type="button"
              className={`${ui.button} ${ui.quiet}`}
              onClick={() => {
                // Never replaces the user's own text: the browser cannot undo that.
                const free = ["", EXAMPLE].includes(box.current!.value.trim());
                if (free) box.current!.value = EXAMPLE;
                setError(free ? null : "Clear the box first, then use the example.");
                box.current!.focus();
              }}
            >
              Use an example
            </button>
          </div>
          <ul id="message-help" className={styles.facts}>
            {(aiOn
              ? [
                  { icon: EyeOff, text: "First we hide email addresses, card numbers, most phone numbers and passwords. Names and street addresses stay, so remove anything private." },
                  { icon: Send, text: "Then the message goes to Claude, an AI model from Anthropic, which normally deletes it within 30 days." },
                  { icon: Laptop, text: `Your draft stays in this browser. ${canSave ? "We store it only if you choose to save it." : "We do not store it."}` },
                ]
              : [
                  { icon: Laptop, text: `The AI is off, so the message stays in this browser${canSave ? " unless you choose to save it" : ""}.` },
                  { icon: CircleHelp, text: "The basic check finds vague words and missing details, but it cannot confirm anything for you." },
                ]
            ).map(({ icon: Icon, text }) => <li key={text}><Icon aria-hidden strokeWidth={1.75} /> {text}</li>)}
          </ul>
        </form>
      </Card>
        <div className={styles.stack}>
          {kept.length > 0 && <KeptReviews kept={kept} />}
          <Card icon={ListChecks} title="What you get">
            <ul className={styles.labels}>
              {LABELS.map(({ icon: Icon, tone, title, text, sample }) => (
                <li key={title}>
                  <span className={`${styles.badge} ${styles[tone]}`}><Icon aria-hidden strokeWidth={2} /></span>
                  <div>
                    <strong>{title}</strong> {text}
                    <p className={styles.samples}>{sample.map((item) => <span key={item}>{item}</span>)}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className={ui.help}>From our example. Then you get a brief to edit, and the questions to send.</p>
          </Card>
        </div>
      </div>
    </main>
  );
}
