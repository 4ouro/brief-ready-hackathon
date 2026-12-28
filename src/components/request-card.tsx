"use client";

import { ArrowDown, MessageSquareText } from "lucide-react";
import { Fragment, useEffect, useRef } from "react";
import type { Span } from "@/lib/rules/text";
import { Card } from "./ui";
import ui from "./ui.module.css";
import styles from "./workspace.module.css";

/** The client's message as plain text, with the selected quote highlighted and vague words underlined. */
export function RequestCard({ message, vague = [], selected = null, onBack }: {
  message: string;
  vague?: Span[];
  selected?: Span | null;
  onBack?: () => void;
}) {
  const mark = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!selected) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    mark.current?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  }, [selected]);

  /** Underlines the vague words between two positions. */
  function pieces(from: number, to: number) {
    const parts = [];
    let at = from;
    for (const { start, end } of vague) {
      const [first, last] = [Math.max(start, at), Math.min(end, to)];
      if (first >= last) continue;
      parts.push(
        <Fragment key={first}>
          {message.slice(at, first)}
          <span className={styles.vague}>{message.slice(first, last)}</span>
        </Fragment>,
      );
      at = last;
    }
    return [...parts, message.slice(at, to)];
  }

  return (
    <Card icon={MessageSquareText} title="Client message">
      <div className={styles.request} tabIndex={0} role="group" aria-label="Full message">
        {selected ? (
          <>
            {pieces(0, selected.start)}
            <mark ref={mark}>{pieces(selected.start, selected.end)}</mark>
            {pieces(selected.end, message.length)}
          </>
        ) : (
          pieces(0, message.length)
        )}
      </div>
      {selected && onBack && (
        <button type="button" className={`${ui.button} ${ui.secondary} ${styles.back}`} onClick={onBack}>
          <ArrowDown aria-hidden strokeWidth={1.75} /> Back to the list
        </button>
      )}
    </Card>
  );
}
