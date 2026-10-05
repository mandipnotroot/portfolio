/*
 * A small, fully static capture the flag for curious visitors:
 *
 * 1. Page source: a base64 comment near the top of index.html points here.
 * 2. Console: whoami() prints the next hint, ROT13 encoded.
 * 3. Page: typing the trigger word decrypts the footer wordmark and reveals
 *    the flag.
 *
 * The flag is XOR obfuscated with the trigger word so it does not show up in
 * a plain text search of the bundle. This is a puzzle, not a secret: anyone
 * determined enough can read it out of the source, which is fine.
 */

const TRIGGER = "orbit";
const ENCODED_FLAG = "Ij4oEgZcRgY2AAdBPRpEGgABWisJQg4FRBgtFgFHMAEWXQYcDw==";
const STAGE_TWO =
  "Svany fgntr: pybfr gur pbafbyr, pyvpx naljurer ba gur cntr, gura glcr gur jbeq beovg.";
const SCRAMBLE_GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789{}_/";
const SCRAMBLE_DURATION_MS = 1400;
const SCRAMBLE_STEP_MS = 45;

declare global {
  interface Window {
    whoami?: () => string;
  }
}

function decodeFlag(): string {
  const bytes = atob(ENCODED_FLAG);
  let flag = "";
  for (let i = 0; i < bytes.length; i++) {
    flag += String.fromCharCode(bytes.charCodeAt(i) ^ TRIGGER.charCodeAt(i % TRIGGER.length));
  }
  return flag;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

function scramble(element: HTMLElement, finalText: string, onDone: () => void): void {
  let start = -1;
  let lastStep = -Infinity;

  const step = (now: number): void => {
    if (start < 0) {
      start = now;
    }
    const progress = Math.min((now - start) / SCRAMBLE_DURATION_MS, 1);
    if (progress >= 1) {
      element.textContent = finalText;
      onDone();
      return;
    }
    if (now - lastStep >= SCRAMBLE_STEP_MS) {
      lastStep = now;
      // Characters lock into place left to right as the progress sweeps across.
      const settled = Math.floor(progress * finalText.length);
      let text = finalText.slice(0, settled);
      for (let i = settled; i < finalText.length; i++) {
        text +=
          finalText[i] === " "
            ? " "
            : SCRAMBLE_GLYPHS[Math.floor(Math.random() * SCRAMBLE_GLYPHS.length)];
      }
      element.textContent = text;
    }
    requestAnimationFrame(step);
  };

  requestAnimationFrame(step);
}

export function initCtf(reducedMotion: boolean): () => void {
  const panel = document.querySelector<HTMLElement>(".ctf-solved");
  const flagSlot = panel?.querySelector<HTMLElement>(".ctf-flag");
  const sendLink = panel?.querySelector<HTMLAnchorElement>(".ctf-send");
  const wordmark = document.querySelector<HTMLElement>(".wordmark-text");
  if (!panel || !flagSlot || !sendLink) {
    return () => {};
  }

  console.log(
    "%cThere is more to this page than what renders.",
    "font: 500 12px/1.6 ui-monospace, monospace; color: #9fb6d8"
  );

  window.whoami = (): string => {
    console.log(
      "%cStage 2 of 3. Thirteen steps around the alphabet:",
      "font: 500 12px/1.6 ui-monospace, monospace; color: #9fb6d8"
    );
    return STAGE_TWO;
  };

  let buffer = "";
  let solved = false;

  const reveal = (): void => {
    const flag = decodeFlag();
    flagSlot.textContent = flag;

    // Reuse the address from the contact section, so it only lives in one place.
    const contactEmail = document.querySelector<HTMLAnchorElement>('.contact-table a[href^="mailto:"]');
    const address = contactEmail?.getAttribute("href") ?? "mailto:";
    sendLink.href = `${address}?subject=${encodeURIComponent(`Flag: ${flag}`)}`;

    panel.hidden = false;
    panel.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "center" });
    panel.focus({ preventScroll: true });
  };

  const solve = (): void => {
    solved = true;
    document.removeEventListener("keydown", onKeyDown);
    if (wordmark && !reducedMotion) {
      scramble(wordmark, wordmark.textContent ?? "", () => {});
    }
    reveal();
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (solved || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) {
      return;
    }
    if (event.key.length !== 1) {
      return;
    }
    buffer = (buffer + event.key.toLowerCase()).slice(-TRIGGER.length);
    if (buffer === TRIGGER) {
      solve();
    }
  };

  document.addEventListener("keydown", onKeyDown);

  return () => {
    document.removeEventListener("keydown", onKeyDown);
    delete window.whoami;
  };
}
