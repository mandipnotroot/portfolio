import type { SpaceScene } from "../scene/Scene";

function parseNudge(value: string | undefined): [number, number] {
  const [x, y] = (value ?? "").trim().split(/\s+/).map(Number);
  return [Number.isFinite(x) ? x : 0, Number.isFinite(y) ? y : 0];
}

/**
 * Elements with `data-scene-nudge="x y"` shift the first person view by a
 * small offset while at least half of them is on screen, so each project slab
 * frames the scene a little differently. The view drifts back to rest when
 * none is active.
 */
export function initSceneNudge(scene: SpaceScene): () => void {
  const elements = Array.from(document.querySelectorAll<HTMLElement>("[data-scene-nudge]"));
  if (elements.length === 0 || !("IntersectionObserver" in window)) {
    return () => {};
  }

  let active: HTMLElement | null = null;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const element = entry.target as HTMLElement;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
          active = element;
          const [x, y] = parseNudge(element.dataset.sceneNudge);
          scene.setSectionNudge(x, y);
        } else if (active === element) {
          active = null;
          scene.setSectionNudge(0, 0);
        }
      }
    },
    { threshold: [0, 0.5] }
  );

  for (const element of elements) {
    observer.observe(element);
  }

  return () => observer.disconnect();
}
