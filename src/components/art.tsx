import styles from "./workspace.module.css";

/** Two balloons carry a client's letter: one line is settled, one is a question, one is empty. Decoration only. */
export function Art() {
  return (
    <svg viewBox="0 0 640 500" preserveAspectRatio="xMidYMin" className={styles.art} aria-hidden>
      <g className={styles.leftBalloon}>
        <path d="M104 268 C 118 236 136 214 150 184" />
        <path className={styles.balloon} d="M150 172 C 96 150 84 104 88 78 C 94 36 122 14 156 14 C 192 14 220 40 222 80 C 224 112 206 154 150 172 Z" />
        <path className={styles.balloon} d="M150 172 L 141 185 L 160 185 Z" />
        <path className={styles.shine} d="M112 92 C 110 64 120 46 138 38" />
      </g>
      <g className={styles.rightBalloon}>
        <path d="M538 258 C 528 232 508 218 500 192" />
        <path className={styles.balloon} d="M500 182 C 450 164 436 124 440 98 C 446 60 472 42 502 42 C 534 42 558 64 562 100 C 564 132 546 166 500 182 Z" />
        <path className={styles.balloon} d="M500 182 L 491 194 L 510 194 Z" />
        <path className={styles.shine} d="M462 110 C 460 86 470 70 486 63" />
      </g>
      {/* The letter hangs between its two upper corners. */}
      <path className={styles.paper} d="M104 268 C 210 338 430 334 538 258 L 580 420 C 452 498 188 502 62 430 Z" />
      <path d="M580 420 C 560 414 548 402 540 384 C 536 402 534 424 530 445" className={styles.paper} />
      <path d="M160 334 l 10 11 l 20 -20" strokeWidth={5} />
      <path d="M220 343 C 300 358 390 356 476 334" />
      <path d="M156 374 c 0 -16 24 -16 23 0 c -1 9 -12 9 -12 18 M 167 402 l 0 1" strokeWidth={4.5} />
      <path d="M218 389 C 296 402 366 402 436 391" />
      <circle cx="166" cy="432" r="11" strokeDasharray="5 6.5" />
      <path d="M216 437 C 272 446 322 447 366 444" strokeDasharray="3 11" />
      <circle cx="104" cy="268" r="6" className={styles.balloon} />
      <circle cx="538" cy="258" r="6" className={styles.balloon} />
    </svg>
  );
}
