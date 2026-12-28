"use client";

import { Check, Copy, type LucideIcon } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { announce } from "./announce";
import styles from "./ui.module.css";

export function Card({ icon: Icon, title, count, action, children }: {
  icon: LucideIcon;
  title: string;
  count?: number;
  action?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className={styles.card} aria-labelledby={id}>
      <div className={styles.cardHead}>
        <Icon aria-hidden strokeWidth={1.75} />
        <h2 id={id} tabIndex={-1}>
          {title} {count !== undefined && <span className={styles.count}>{count}</span>}
        </h2>
        {action}
      </div>
      <div className={styles.sheet}>{children}</div>
    </section>
  );
}

export function CopyButton({ label, text, kind = "secondary", iconOnly = false }: {
  label: string;
  text: string;
  kind?: "primary" | "secondary";
  iconOnly?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      announce("Copied");
    } catch (error) {
      console.warn("Copy failed", error);
      announce("Your browser blocked copying. Select the text and copy it yourself.");
    }
  }
  const Icon = copied ? Check : Copy;
  return (
    <button
      type="button"
      className={`${styles.button} ${iconOnly ? styles.iconOnly : styles[kind]}`}
      onClick={copy}
      aria-label={iconOnly ? label : undefined}
    >
      <Icon aria-hidden strokeWidth={1.75} />
      {!iconOnly && label}
    </button>
  );
}
