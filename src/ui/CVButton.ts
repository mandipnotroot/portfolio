export function initCVButton(link: HTMLAnchorElement, reducedMotion: boolean): void {
  if (reducedMotion) {
    return;
  }

  link.addEventListener(
    "pointermove",
    (event) => {
      const rect = link.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * 100;
      const y = ((event.clientY - rect.top) / rect.height) * 100;
      link.style.setProperty("--pointer-x", `${x}%`);
      link.style.setProperty("--pointer-y", `${y}%`);
    },
    { passive: true }
  );
}
