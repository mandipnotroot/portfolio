const HIDE_AFTER_PX = 120;
const DIRECTION_SLOP_PX = 8;

/**
 * Marks the nav link of the section on screen, fills a hairline progress bar,
 * and flags scrolling down so small screens can tuck the bar away (CSS decides
 * whether that flag hides anything). Document height is measured only on
 * resize; the scroll path reads `scrollY` once per animation frame.
 */
export function initTopbar(): () => void {
  const topbar = document.querySelector<HTMLElement>(".topbar");
  const progress = topbar?.querySelector<HTMLElement>(".topbar-progress");
  if (!topbar) {
    return () => {};
  }

  const controller = new AbortController();
  const options = { passive: true, signal: controller.signal };

  const links = new Map<string, HTMLAnchorElement>();
  for (const link of topbar.querySelectorAll<HTMLAnchorElement>(".topbar-nav a")) {
    links.set(link.hash.slice(1), link);
  }

  let observer: IntersectionObserver | null = null;
  if ("IntersectionObserver" in window && links.size > 0) {
    // A section counts as current while it crosses a thin band a third of the
    // way down the viewport, which matches where the eye rests while reading.
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const link = links.get(entry.target.id);
          if (!link) continue;
          if (entry.isIntersecting) link.setAttribute("aria-current", "true");
          else link.removeAttribute("aria-current");
        }
      },
      { rootMargin: "-33% 0px -66% 0px" }
    );
    for (const id of links.keys()) {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    }
  }

  let maxScroll = 1;
  let lastY = window.scrollY;
  let frameId: number | null = null;

  const update = (): void => {
    frameId = null;
    const y = window.scrollY;
    progress?.style.setProperty("--progress", String(Math.min(1, Math.max(0, y / maxScroll))));

    const keepVisible = y < HIDE_AFTER_PX || topbar.contains(document.activeElement);
    if (keepVisible || y < lastY - DIRECTION_SLOP_PX) {
      topbar.classList.remove("is-tucked");
      lastY = y;
    } else if (y > lastY + DIRECTION_SLOP_PX) {
      topbar.classList.add("is-tucked");
      lastY = y;
    }
  };

  const schedule = (): void => {
    if (frameId === null) frameId = requestAnimationFrame(update);
  };

  const measure = (): void => {
    maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    schedule();
  };

  const resizeObserver = new ResizeObserver(measure);
  resizeObserver.observe(document.body);
  window.addEventListener("scroll", schedule, options);
  window.addEventListener("resize", measure, options);
  topbar.addEventListener("focusin", () => topbar.classList.remove("is-tucked"), { signal: controller.signal });
  measure();

  return () => {
    controller.abort();
    observer?.disconnect();
    resizeObserver.disconnect();
    if (frameId !== null) cancelAnimationFrame(frameId);
  };
}
