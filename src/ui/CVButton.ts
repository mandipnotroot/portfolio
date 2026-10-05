export function initCVButton(link: HTMLAnchorElement, reducedMotion: boolean): void {
  if (reducedMotion) {
    return;
  }

  let pendingX = 0;
  let pendingY = 0;
  let frameId: number | null = null;

  const apply = (): void => {
    frameId = null;
    const rect = link.getBoundingClientRect();
    link.style.setProperty("--pointer-x", `${((pendingX - rect.left) / rect.width) * 100}%`);
    link.style.setProperty("--pointer-y", `${((pendingY - rect.top) / rect.height) * 100}%`);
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
