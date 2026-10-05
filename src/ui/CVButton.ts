export function initCVButton(link: HTMLAnchorElement, reducedMotion: boolean): void {
  if (reducedMotion) {
    return;
  }

  let pendingX = 0;
  let pendingY = 0;
  let frameId: number | null = null;
  let rect: DOMRect | null = null;
  let scrollY = 0;

  link.addEventListener("pointerenter", () => {
    rect = link.getBoundingClientRect();
    scrollY = window.scrollY;
  }, { passive: true });
  link.addEventListener("pointerleave", () => {
    if (frameId !== null) cancelAnimationFrame(frameId);
    frameId = null;
    rect = null;
  }, { passive: true });

  const apply = (): void => {
    frameId = null;
    if (!rect) return;
    link.style.setProperty("--pointer-x", `${((pendingX - rect.left) / rect.width) * 100}%`);
    link.style.setProperty("--pointer-y", `${((pendingY - rect.top + window.scrollY - scrollY) / rect.height) * 100}%`);
  };

  link.addEventListener(
    "pointermove",
    (event) => {
      pendingX = event.clientX;
      pendingY = event.clientY;
      if (frameId === null) {
        frameId = requestAnimationFrame(apply);
      }
    },
    { passive: true }
  );
}
