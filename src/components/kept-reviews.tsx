"use client";

import { History, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { announce } from "./announce";
import { deleteKept, openKept, type Kept } from "./draft-store";
import { Card } from "./ui";
import ui from "./ui.module.css";
import styles from "./workspace.module.css";

const when = (date: string) => new Date(date).toLocaleString("en", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const start = (message: string) => {
  const line = message.replace(/\s+/g, " ");
  return line.length > 100 ? `${line.slice(0, 100).replace(/\s+\S*$/, "")}\u2026` : line;
};

/** The reviews the user put aside, on the first screen. */
export function KeptReviews({ kept }: { kept: Kept[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [chosen, setChosen] = useState<Kept | null>(null);
  return (
    <Card icon={History} title="Your reviews in this browser" count={kept.length}>
      <ul className={styles.list}>
        {kept.map((item) => (
          <li key={item.id} className={styles.item}>
            <button type="button" className={`${styles.point} ${styles.kept}`} onClick={() => openKept(item.id)}>
              <span className={styles.title}>{start(item.draft.message)}</span>
              <span className={styles.reason}>Kept {when(item.keptAt)}{item.saved.copies.length > 0 && ", also saved with a link"}</span>
            </button>
            <button
              type="button"
              className={`${ui.button} ${ui.iconOnly} ${styles.itemAction}`}
              aria-label={`Delete review: ${start(item.draft.message)}`}
              onClick={() => {
                setChosen(item);
                dialog.current!.showModal();
              }}
            >
              <Trash2 aria-hidden strokeWidth={1.75} />
            </button>
          </li>
        ))}
      </ul>
      <dialog ref={dialog} className={styles.dialog} aria-labelledby="delete-title">
        <h2 id="delete-title">Delete this review?</h2>
        <p>
          {chosen && <>{"\u201c"}{start(chosen.draft.message)}{"\u201d"} </>}
          and your changes to it will be removed from this browser. This cannot be undone.
          {chosen && chosen.saved.copies.length > 0 && " Copies you saved with a link stay online until their date."}
        </p>
        <div className={styles.row}>
          <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={() => dialog.current!.close()}>Cancel</button>
          <button
            type="button"
            className={`${ui.button} ${ui.primary}`}
            onClick={() => {
              dialog.current!.close();
              deleteKept(chosen!.id);
              announce("The review is deleted");
              document.getElementById("message")?.focus();
            }}
          >
            Delete it
          </button>
        </div>
      </dialog>
    </Card>
  );
}
