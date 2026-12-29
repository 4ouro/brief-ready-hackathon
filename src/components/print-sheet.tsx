import { briefTitle, checklistLines, openText, SECTION_TITLE, type BriefSection } from "@/lib/draft";
import styles from "./print.module.css";

/** What goes on paper or into a PDF. The screen hides it, and printing hides everything else. */
export function PrintSheet({ brief, name }: { brief: BriefSection[]; name: string }) {
  const checklist = checklistLines(brief);
  return (
    <article className={styles.sheet} data-print-sheet>
      <h1>{name.trim() || "Project brief"}</h1>
      {name.trim() && <p>Project brief</p>}
      {brief.filter(({ lines, open }) => lines.length + open.length > 0).map(({ section, lines, open }) => (
        <section key={section}>
          <h2>{SECTION_TITLE[section]}</h2>
          <ul>
            {lines.map((line) => <li key={line.id}>{line.text}</li>)}
            {open.map(({ id, label }) => <li key={id} className={styles.open}>{openText(label)}</li>)}
          </ul>
        </section>
      ))}
      {checklist.length > 0 && (
        <section>
          <h2>Deliverables checklist</h2>
          <ul className={styles.checklist}>{checklist.map((line) => <li key={line.id}>{line.text}</li>)}</ul>
        </section>
      )}
    </article>
  );
}

/** Opens the browser's print window, where "Save as PDF" is a choice. The page title becomes the name of the file. */
export function printBrief(name: string) {
  const title = document.title;
  document.title = briefTitle(name);
  window.addEventListener("afterprint", () => (document.title = title), { once: true });
  window.print();
}
