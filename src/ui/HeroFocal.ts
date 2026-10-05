import type { SpaceScene } from "../scene/Scene";

/**
 * Masks the hero name wherever the scene's focal planet is drawn, so the type
 * reads as sitting behind the planet. The layer must span the hero box, and
 * the hero must start at the top of the document, so viewport coordinates
 * only need the scroll offset added.
 */
export function initHeroFocal(scene: SpaceScene, hero: HTMLElement, layer: HTMLElement): () => void {
  let heroVisible = true;
  let scrollY = window.scrollY;
  let lastX = Number.NaN;
  let lastY = Number.NaN;
  let lastRadius = Number.NaN;

  const onScroll = (): void => {
    scrollY = window.scrollY;
  };

  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      heroVisible = entry.isIntersecting;
    }
  });
  observer.observe(hero);
  window.addEventListener("scroll", onScroll, { passive: true });

  scene.onFocalProjected((x, y, radius) => {
    if (!heroVisible) {
      return;
    }
    const localY = y + scrollY;
    // Sub pixel changes are invisible but would still repaint the whole title layer.
    if (Math.abs(x - lastX) < 0.5 && Math.abs(localY - lastY) < 0.5 && Math.abs(radius - lastRadius) < 0.5) {
      return;
    }
    lastX = x;
    lastY = localY;
    lastRadius = radius;
    if (radius <= 0) {
      layer.classList.remove("has-focal");
      return;
    }
    layer.style.setProperty("--focal-x", `${x.toFixed(1)}px`);
    layer.style.setProperty("--focal-y", `${localY.toFixed(1)}px`);
    layer.style.setProperty("--focal-r", `${radius.toFixed(1)}px`);
    layer.classList.add("has-focal");
  });

  return () => {
    scene.onFocalProjected(null);
    observer.disconnect();
    window.removeEventListener("scroll", onScroll);
  };
}
