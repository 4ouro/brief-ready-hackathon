"use client";

import { CircleAlert, MessageSquareText } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { MAX_MESSAGE_LENGTH, MIN_MESSAGE_LENGTH } from "@/lib/contract";
import { maskPrivate } from "@/lib/rules/mask";
import { Card } from "./ui";
import ui from "./ui.module.css";
import styles from "./workspace.module.css";

const EXAMPLE = `Hi! I run a small bakery and I need a modern website with 5 pages. It should be clean and easy to use, and people must be able to order cakes online. No blog please.

I will send the photos. I do not have a logo yet. We want to open the shop by 15 March, so ASAP is best.`;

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

export function PasteView({ aiOn, startText, onReview }: {
  aiOn: boolean;
  startText: string;
  onReview: (message: string, useAi: boolean) => void;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [error, setError] = useState<string | null>(null);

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
    <main className={`${styles.main} ${styles.narrow} ${styles.stack}`}>
      <div className={styles.intro}>
        <h1 className={styles.pasteTitle}>Know what your client really asked for</h1>
        <p>Paste their message. You will see what is confirmed, what is unclear and what is missing before you send a price.</p>
      </div>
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
          <p id="message-help" className={ui.help}>
            {aiOn
              ? "We first hide email addresses, card numbers, most phone numbers and passwords written like \u201cpassword: abc1\u201d. Then the message goes to Claude, an AI model from Anthropic, which normally deletes it within 30 days. Names and street addresses are not hidden, so read the message and remove anything private. We do not store the message ourselves. Your draft stays in this browser."
              : "The AI is off, so the message never leaves this browser. The basic check finds vague words and missing details, but it cannot confirm anything for you."}
          </p>
        </form>
      </Card>
    </main>
  );
}
