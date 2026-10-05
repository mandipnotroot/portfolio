const COUNTER_DURATION_MS = 1100;

function easeOutExpo(t: number): number {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

function runCounter(element: HTMLElement): void {
  const target = Number.parseInt(element.dataset.count ?? "", 10);
  if (!Number.isFinite(target)) {
    return;
  }
  const digits = Math.max(2, String(target).length);
  const format = (value: number): string => String(value).padStart(digits, "0");
  let start = -1;
  let lastValue = -1;
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  const step = (now: number): void => {
    if (start < 0) {
      start = now;
    }
    const progress = motionQuery.matches ? 1 : Math.min((now - start) / COUNTER_DURATION_MS, 1);
    const value = Math.round(easeOutExpo(progress) * target);
    if (value !== lastValue) {
      element.textContent = format(value);
      lastValue = value;
    }
    if (progress < 1) {
      requestAnimationFrame(step);
    }
  };

  element.textContent = format(0);
  requestAnimationFrame(step);
}

/**
 * Reveals `.reveal` blocks (fade and rise), `.reveal-lines` blocks (each
 * `.line` slides up from behind its own mask, staggered), and counts
 * `[data-count]` numerals up from zero. Without JavaScript, or with reduced
 * motion, none of this is armed and the content is simply visible.
 */
export function initScrollReveal(reducedMotion: boolean): void {
  if (reducedMotion || !("IntersectionObserver" in window)) {
    return;
  }

  const blocks = Array.from(document.querySelectorAll<HTMLElement>(".reveal, .reveal-lines"));
  const counters = Array.from(document.querySelectorAll<HTMLElement>("[data-count]"));
  if (blocks.length === 0 && counters.length === 0) {
    return;
  }

  for (const block of document.querySelectorAll<HTMLElement>(".reveal-lines")) {
    block.querySelectorAll<HTMLElement>(".line-inner").forEach((line, index) => {
      line.style.setProperty("--i", String(index));
    });
  }

  document.body.classList.add("js-reveal");

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) {
          continue;
        }
        const target = entry.target as HTMLElement;
        observer.unobserve(target);
        if (target.dataset.count !== undefined) {
          runCounter(target);
        } else {
          target.classList.add("is-visible");
        }
      }
    },
    // Threshold 0: elements start offset downward, so a ratio threshold could
    // leave items near the bottom of the viewport hidden forever.
    { threshold: 0, rootMargin: "0px 0px -5% 0px" }
  );

  for (const element of blocks) {
    observer.observe(element);
  }
  for (const element of counters) {
    observer.observe(element);
  }
}
