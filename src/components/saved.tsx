"use client";

import { Link2, LoaderCircle, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Draft } from "@/lib/draft";
import { announce } from "./announce";
import { deleteProject, openProject, saveProject } from "./api";
import { keepDraft, saveDraft, updateSaved, type Saved } from "./draft-store";
import { CopyButton } from "./ui";
import ui from "./ui.module.css";
import styles from "./workspace.module.css";

/** The secret stands after the #, so browsers never send it to a server as part of the address. */
const linkTo = (secret: string) => `${location.origin}/#open=${secret}`;
export const secretIn = (hash: string) => /^#open=([\w-]{43})$/.exec(hash)?.[1] ?? null;

const day = (date: string) => new Date(date).toLocaleDateString("en", { day: "numeric", month: "long", year: "numeric" });

/** Saves a copy on the server, only when the user asks, and manages the copies of this draft. */
export function SaveButton({ draft, saved }: { draft: Draft; saved: Saved }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { copies } = saved;
  const upToDate = copies.length > 0 && saved.last === JSON.stringify(draft);

  async function save() {
    setBusy("save");
    const { data, problem: failed } = await saveProject(draft);
    setBusy(null);
    setProblem(failed);
    if (!data) return;
    const { secret, expiresAt } = data;
    updateSaved((current) => ({ copies: [{ secret, expiresAt }, ...current.copies], last: JSON.stringify(draft) }));
    announce("Saved. Your link is ready.");
  }

  async function remove(secret: string) {
    setBusy(secret);
    const answer = await deleteProject(secret);
    setBusy(null);
    // "Not found" is what the user wanted: the copy is gone.
    const gone = answer.data !== null || answer.code === "not_found";
    setProblem(gone ? null : answer.problem);
    if (!gone) return;
    updateSaved((current) => ({
      copies: current.copies.filter((copy) => copy.secret !== secret),
      last: current.copies[0]?.secret === secret ? "" : current.last,
    }));
    announce("The saved copy is deleted. Its link no longer works.");
    dialog.current?.querySelector("h2")?.focus();
  }

  return (
    <>
      <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={() => dialog.current!.showModal()}>
        <Link2 aria-hidden strokeWidth={1.75} /> {copies.length > 0 ? "Saved link" : "Save with a link"}
      </button>
      <dialog ref={dialog} className={`${styles.dialog} ${styles.wide}`} aria-labelledby="save-title">
        <h2 id="save-title" tabIndex={-1}>Save this project</h2>
        <p>
          We store the message, the review, your brief and your questions for 30 days, then delete them.
          Anyone with the link can read all of it and can delete it. Share it with your team, not with the client.
          For the client, use the PDF or copy the questions.
        </p>
        {copies.length > 0 && (
          <ul className={styles.copies}>
            {copies.map(({ secret, expiresAt }, index) => (
              <li key={secret}>
                <label className={ui.label} htmlFor={`link-${index}`}>{index === 0 ? "Newest link" : "Earlier link"}</label>
                <input id={`link-${index}`} className={ui.field} readOnly value={linkTo(secret)} onFocus={(event) => event.target.select()} />
                <div className={styles.row}>
                  <CopyButton label="Copy link" text={linkTo(secret)} />
                  <button type="button" className={`${ui.button} ${ui.quiet}`} disabled={busy !== null} onClick={() => remove(secret)}>
                    <Trash2 aria-hidden strokeWidth={1.75} /> {busy === secret ? "Deleting" : "Delete copy"}
                  </button>
                  <span className={ui.help}>Works until {day(expiresAt)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
        {copies.length > 0 && /^(?:localhost|127\.|\[::1\])/.test(location.hostname) && (
          <p>This link starts with {location.host}, so it opens only on this computer until the site is online.</p>
        )}
        {problem && <p className={ui.error} role="alert">{problem}</p>}
        <div className={styles.row}>
          {upToDate ? (
            <span className={`${ui.help} ${styles.grow}`}>This link has your latest changes.</span>
          ) : (
            copies.length > 0 && <span className={`${ui.help} ${styles.grow}`}>You changed something since the newest link.</span>
          )}
          <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={() => dialog.current!.close()}>Close</button>
          {!upToDate && (
            <button type="button" className={`${ui.button} ${ui.primary}`} disabled={busy !== null} onClick={save}>
              {busy === "save" ? "Saving" : copies.length > 0 ? "Save a new link" : "Save and get a link"}
            </button>
          )}
        </div>
      </dialog>
    </>
  );
}

/** Opens a project from its link. A review that is already open goes on the list of kept reviews. */
export function OpenSaved({ secret }: { secret: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [problem, setProblem] = useState<string | null>(null);

  // Takes the secret out of the address and out of the browser's history.
  const leave = () => location.replace("#questions");

  const open = useCallback(async () => {
    const { data, problem: failed } = await openProject(secret);
    if (!data) return setProblem(failed);
    if (!keepDraft()) return setProblem("This browser has no room for another review. Delete one first, then open the link again.");
    saveDraft(data.draft, { copies: [{ secret, expiresAt: data.expiresAt }], last: JSON.stringify(data.draft) });
    leave();
    announce("The saved project is open");
  }, [secret]);

  const started = useRef(false);
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
    if (started.current) return;
    started.current = true;
    void open();
  }, [open]);

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="open-title" onCancel={leave}>
      <h2 id="open-title">{problem ? "The project did not open" : "Opening the project"}</h2>
      <p role="status">{problem ?? <LoaderCircle aria-label="Loading" className={styles.spin} />}</p>
      <div className={styles.row}>
        <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={leave}>Close</button>
        {problem && (
          <button type="button" className={`${ui.button} ${ui.primary}`} onClick={() => { setProblem(null); void open(); }}>Try again</button>
        )}
      </div>
    </dialog>
  );
}
