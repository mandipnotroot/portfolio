const STOP_SELECTOR = ".hero, #about, #skills, .projects-head, .slab, .statement-section, #contact, #sky-notes, .site-footer";
const WHEEL_THRESHOLD = 24;
const WHEEL_QUIET_MS = 180;
// Sections taller than the viewport are read in steps of this fraction.
const STEP_FRACTION = 0.85;
const TOUR_DWELL_MS = 3800;
const TOUR_DWELL_REDUCED_MS = 5500;

interface Stop {
  start: number;
  end: number;
}

type Easing = (t: number) => number;

const easeOutQuart: Easing = (t) => 1 - (1 - t) ** 4;
const easeInOutCubic: Easing = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.closest("input, textarea, select, button, summary, [role='button'], dialog") !== null
  );
}

/**
 * Turns scrolling into a guided sequence:
 *
 * - Snapping: one wheel gesture, Page Up/Down, or Space glides to the next or
 *   previous section. Sections taller than the viewport are read in steps
 *   before moving on. Native scrolling is untouched for touch, arrow keys,
 *   and the scrollbar, and the whole thing is off under reduced motion.
 * - Tour: the top bar button plays the page on its own, resting on each
 *   section, and stops at the first wheel, touch, click, or key press.
 *
 * Section positions are measured only on resize.
 */
export function initAutoScroll(reducedMotion: boolean): () => void {
  const elements = Array.from(document.querySelectorAll<HTMLElement>(STOP_SELECTOR));
  if (elements.length === 0) {
    return () => {};
  }

  const root = document.documentElement;
  const tourButton = document.querySelector<HTMLButtonElement>(".topbar-tour");
  const controller = new AbortController();
  const signal = controller.signal;
  const snapping = !reducedMotion;

  let stops: Stop[] = [];
  let viewport = window.innerHeight;
  let maxScroll = 0;

  const measure = (): void => {
    viewport = window.innerHeight;
    maxScroll = Math.max(0, root.scrollHeight - viewport);
    const padding = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    const scrollY = window.scrollY;
    stops = elements.map((element) => {
      const rect = element.getBoundingClientRect();
      const top = rect.top + scrollY;
      // The hero and the slabs already pad their content below the top bar.
      const offset = element.classList.contains("slab") || element.classList.contains("hero") ? 0 : padding;
      return { start: clamp(top - offset, 0, maxScroll), end: top + rect.height };
    });
  };

  const nextTarget = (y: number, direction: 1 | -1): number | null => {
    let index = 0;
    for (let i = 0; i < stops.length; i++) {
      if (stops[i].start <= y + 2) index = i;
    }
    const stop = stops[index];
    const step = viewport * STEP_FRACTION;
    // Avoid a tiny final step inside a tall section.
    const minStep = viewport * 0.15;

    if (direction > 0) {
      const next = stops[index + 1];
      const limit = Math.min(stop.end - viewport, next ? next.start : maxScroll, maxScroll);
      if (limit > y + 2) {
        return limit - (y + step) < minStep ? limit : y + step;
      }
      if (next) return next.start;
      return y < maxScroll - 2 ? maxScroll : null;
    }

    if (y > stop.start + 2) {
      return y - step - stop.start < minStep ? stop.start : y - step;
    }
    const previous = stops[index - 1];
    if (previous) return Math.max(previous.start, Math.min(previous.end - viewport, y - step));
    return y > 2 ? 0 : null;
  };

  // Glide: a short eased animation that owns the scroll position.
  let frame: number | null = null;
  let glideFrom = 0;
  let glideTarget = 0;
  let glideStart = -1;
  let glideDuration = 0;
  let glideEase: Easing = easeOutQuart;
  let onArrive: (() => void) | null = null;

  const tick = (now: number): void => {
    if (glideStart < 0) glideStart = now;
    const t = Math.min(1, (now - glideStart) / glideDuration);
    window.scrollTo({ top: glideFrom + (glideTarget - glideFrom) * glideEase(t), behavior: "instant" });
    if (t < 1) {
      frame = requestAnimationFrame(tick);
      return;
    }
    frame = null;
    const arrive = onArrive;
    onArrive = null;
    arrive?.();
  };

  const cancelGlide = (): void => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    onArrive = null;
  };

  const glide = (target: number, ease: Easing, arrive?: () => void): void => {
    cancelGlide();
    glideFrom = window.scrollY;
    glideTarget = clamp(target, 0, maxScroll);
    const distance = Math.abs(glideTarget - glideFrom);
    if (reducedMotion || distance < 1) {
      window.scrollTo({ top: glideTarget, behavior: "instant" });
      arrive?.();
      return;
    }
    glideStart = -1;
    glideDuration = clamp(700 + distance * 0.35, 900, 1500);
    glideEase = ease;
    onArrive = arrive ?? null;
    frame = requestAnimationFrame(tick);
  };

  // Tour
  let touring = false;
  let dwellTimer: number | null = null;

  const renderTour = (): void => {
    if (!tourButton) return;
    tourButton.setAttribute("aria-pressed", String(touring));
    tourButton.querySelector("use")?.setAttribute("href", touring ? "#i-pause" : "#i-play");
  };

  const rest = (): void => {
    if (touring) dwellTimer = window.setTimeout(advance, reducedMotion ? TOUR_DWELL_REDUCED_MS : TOUR_DWELL_MS);
  };

  function advance(): void {
    dwellTimer = null;
    const target = nextTarget(window.scrollY, 1);
    if (target === null) {
      stopTour();
      return;
    }
    glide(target, easeInOutCubic, rest);
  }

  const startTour = (): void => {
    touring = true;
    renderTour();
    // From the very end, the tour starts over from the top.
    if (nextTarget(window.scrollY, 1) === null) glide(0, easeInOutCubic, rest);
    else advance();
  };

  function stopTour(): void {
    if (!touring) return;
    touring = false;
    if (dwellTimer !== null) window.clearTimeout(dwellTimer);
    dwellTimer = null;
    cancelGlide();
    renderTour();
  }

  // Input
  let wheelTotal = 0;
  let lastWheel = -Infinity;
  let wheelLocked = false;

  const onWheel = (event: WheelEvent): void => {
    stopTour();
    if (!snapping || event.ctrlKey || event.defaultPrevented || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
      return;
    }
    if (event.target instanceof Element && event.target.closest("dialog")) return;

    event.preventDefault();
    const quiet = event.timeStamp - lastWheel > WHEEL_QUIET_MS;
    lastWheel = event.timeStamp;
    // One gesture, one section: trackpad momentum keeps the lock until the
    // wheel goes quiet.
    if (frame !== null) return;
    if (wheelLocked && !quiet) return;
    wheelLocked = false;
    if (quiet) wheelTotal = 0;

    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport : 1;
    wheelTotal += event.deltaY * scale;
    if (Math.abs(wheelTotal) < WHEEL_THRESHOLD) return;

    const target = nextTarget(window.scrollY, wheelTotal > 0 ? 1 : -1);
    wheelTotal = 0;
    if (target === null) return;
    wheelLocked = true;
    glide(target, easeOutQuart);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.target === tourButton || event.key === "Shift") return;
    stopTour();
    if (!snapping || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;

    let direction: 1 | -1 | 0 = 0;
    if (event.key === "PageDown" || (event.key === " " && !event.shiftKey)) direction = 1;
    else if (event.key === "PageUp" || (event.key === " " && event.shiftKey)) direction = -1;
    if (direction === 0) {
      cancelGlide();
      return;
    }
    if (isInteractiveTarget(event.target)) return;

    // Repeated presses queue up from where the current glide is heading.
    const target = nextTarget(frame !== null ? glideTarget : window.scrollY, direction);
    event.preventDefault();
    if (target !== null) glide(target, easeOutQuart);
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (tourButton && event.target instanceof Node && tourButton.contains(event.target)) return;
    stopTour();
    cancelGlide();
  };

  const resizeObserver = new ResizeObserver(measure);
  resizeObserver.observe(document.body);
  window.addEventListener("resize", measure, { passive: true, signal });
  window.addEventListener("wheel", onWheel, { passive: false, signal });
  window.addEventListener("touchstart", stopTour, { passive: true, signal });
  window.addEventListener("pointerdown", onPointerDown, { passive: true, signal });
  document.addEventListener("keydown", onKeyDown, { signal });
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) stopTour();
    },
    { signal }
  );
  measure();

  // The glide replaces CSS snapping, which would otherwise pull against it.
  if (snapping) root.classList.add("auto-scroll");

  if (tourButton) {
    tourButton.addEventListener("click", () => (touring ? stopTour() : startTour()), { signal });
    renderTour();
    tourButton.hidden = false;
  }

  return () => {
    stopTour();
    cancelGlide();
    controller.abort();
    resizeObserver.disconnect();
    root.classList.remove("auto-scroll");
    if (tourButton) tourButton.hidden = true;
  };
}
