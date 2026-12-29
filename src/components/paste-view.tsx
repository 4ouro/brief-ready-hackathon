"use client";

import { Check, CircleAlert, CircleDashed, CircleHelp } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { MAX_MESSAGE_LENGTH, MIN_MESSAGE_LENGTH } from "@/lib/contract";
import { maskPrivate } from "@/lib/rules/mask";
import { readPending } from "./draft-store";
import { Art } from "./art";
import ui from "./ui.module.css";
import styles from "./workspace.module.css";

const EXAMPLE = `Hi! I run a small bakery and I need a modern website with 5 pages. It should be clean and easy to use, and people must be able to order cakes online. No blog please.

I will send the photos. I do not have a logo yet. We want to open the shop by 15 March, so ASAP is best.`;

/** The three labels, explained before the user meets them. */
const LABELS = [
  { icon: Check, tone: "ok", title: "Confirmed", text: "What the client said, in their own words" },
  { icon: CircleHelp, tone: "warn", title: "Unclear", text: "Vague words, doubts and contradictions" },
  { icon: CircleDashed, tone: "bad", title: "Missing", text: "What nobody has decided yet" },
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

export function PasteView({ aiOn, canSave, startText, onReview }: {
  aiOn: boolean;
  canSave: boolean;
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
    <main className={`${styles.main} ${styles.first}`}>
      <div className={styles.hero}>
        <h1 className={styles.wordmark}><span>Brief</span> <span>Ready</span></h1>
        <div className={styles.heroParts}>
          <Art />
          <form className={styles.heroSide} onSubmit={submit} noValidate>
            <p>Know what your client really asked for. Paste their message and see what is confirmed, what is unclear and what is missing before you send a price.</p>
            <div className={styles.messageBox}>
              <div className={`${styles.row} ${styles.between}`}>
                <label htmlFor="message">Paste one message</label>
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
              {/* The browser keeps the text, so words typed before the page is ready are not lost. */}
              <textarea
                ref={box}
                id="message"
                className={`${ui.field} ${styles.message} ${error ? styles.invalid : ""}`}
                placeholder="A chat, an email or a project post"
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
              <button type="submit" className={`${ui.button} ${ui.primary} ${styles.wideButton}`}>Review message</button>
              {aiOn && <button type="button" className={`${ui.button} ${ui.quiet}`} onClick={() => start(false)}>Check without AI</button>}
            </div>
            <p id="message-help" className={`${ui.help} ${styles.privacy}`}>
              {aiOn
                ? `We hide email addresses, card numbers, most phone numbers and passwords first. Names and street addresses stay, so remove anything private. Then Claude, an AI model from Anthropic, reads it and normally deletes it within 30 days. Your draft stays in this browser. ${canSave ? "We store it only if you choose to save it." : "We do not store it."}`
                : `The AI is off, so the message stays in this browser${canSave ? " unless you choose to save it" : ""}. The basic check finds vague words and missing details, but it cannot confirm anything for you.`}
            </p>
          </form>
        </div>
      </div>
      <ul className={styles.labels} aria-label="What you get">
        {LABELS.map(({ icon: Icon, tone, title, text }) => (
          <li key={title}><strong><Icon aria-hidden strokeWidth={2} className={styles[tone]} />{title}</strong> {text}</li>
        ))}
      </ul>
    </main>
  );
}
