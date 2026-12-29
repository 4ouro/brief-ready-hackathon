"use client";

import { Moon, Sun } from "lucide-react";
import ui from "./ui.module.css";

/** Reads the theme at the moment of the change, so two quick clicks give two changes. */
function switchTheme() {
  const root = document.documentElement;
  const dark = root.dataset.theme !== "dark";
  if (dark) root.dataset.theme = "dark";
  else delete root.dataset.theme;
  try {
    localStorage.setItem("briefready.theme", dark ? "dark" : "light");
  } catch (error) {
    console.warn("The theme was not saved", error);
  }
}

/** Chrome 158 crashes the tab when a transition ends while its circle still moves, so the circle is always cancelled first. */
let circle: Animation | undefined;

/** The new theme grows out of the top right corner. Without browser support, or with reduced motion, it just switches. */
function toggle() {
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return switchTheme();

  circle?.cancel();
  const [x, y] = [document.documentElement.clientWidth, 0];
  const transition = document.startViewTransition(switchTheme);
  // The browser gives every click to the whole page while the circle grows. End it, and pass the click on.
  const passOn = async ({ target, clientX, clientY }: MouseEvent) => {
    if (target !== document.documentElement) return;
    circle?.cancel();
    transition.skipTransition();
    await transition.finished;
    const control = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>("a, button, input, select, textarea");
    control?.focus();
    control?.click();
  };
  document.addEventListener("click", passOn, { once: true });
  void transition.finished.finally(() => document.removeEventListener("click", passOn));
  transition.ready.then(
    () => {
      circle = document.documentElement.animate(
        { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${Math.hypot(x, innerHeight)}px at ${x}px ${y}px)`] },
        { duration: 550, easing: "cubic-bezier(0.4, 0, 0.2, 1)", pseudoElement: "::view-transition-new(root)" },
      );
    },
    // A second click or a hidden tab skips the effect. The theme has changed anyway.
    () => {},
  );
}

export function ThemeButton() {
  return (
    <button type="button" className={`${ui.button} ${ui.iconOnly}`} aria-label="Switch between light and dark" onClick={toggle}>
      <Moon aria-hidden strokeWidth={1.75} className="light-only" />
      <Sun aria-hidden strokeWidth={1.75} className="dark-only" />
    </button>
  );
}
