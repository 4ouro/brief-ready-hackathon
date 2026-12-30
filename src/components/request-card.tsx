import type { Span } from "@/lib/rules/text";
import { Card } from "./ui";
import styles from "./workspace.module.css";

/** The client's message as plain text in a box, with an optional note. The clear parts are marked. */
export function RequestCard({ message, note, clear = [] }: { message: string; note?: string; clear?: Span[] }) {
  return (
    <div className={styles.source}>
      <Card title="Client message">
        {note && <p className={styles.sourceNote}>{note}</p>}
        <div className={styles.request} tabIndex={0} role="group" aria-label="Full message">
          {clear.map(({ start, end }, index) => (
            <span key={start}>
              {message.slice(clear[index - 1]?.end ?? 0, start)}
              <mark>{message.slice(start, end)}</mark>
            </span>
          ))}
          {message.slice(clear.at(-1)?.end ?? 0)}
        </div>
      </Card>
    </div>
  );
}
