let timer: ReturnType<typeof setTimeout> | undefined;

/** Shows a short message at the bottom of the page and reads it to screen readers. */
export function announce(text: string) {
  const box = document.getElementById("announcer");
  if (!box) return;
  clearTimeout(timer);
  // Emptied first, so the same message is read again the second time.
  box.textContent = "";
  timer = setTimeout(() => {
    box.textContent = text;
    timer = setTimeout(() => (box.textContent = ""), 3500);
  }, 50);
}
