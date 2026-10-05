import type { SpaceScene } from "../scene/Scene";

function parseNudge(value: string | undefined): [number, number] {
  const [x, y] = (value ?? "").trim().split(/\s+/).map(Number);
  return [Number.isFinite(x) ? x : 0, Number.isFinite(y) ? y : 0];
}

/**
 * Content sections can steer the first person view while at least half of
 * them is on screen:
 *
 * - `data-scene-nudge="x y"` shifts the view by a small offset.
 * - `data-scene-focus="<destination id>"` slowly turns toward that
 *   destination planet and drifts closer to it.
 *
 * Both return to rest when no such section is active.
 */
export function initSceneNudge(scene: SpaceScene): () => void {
  const elements = Array.from(
    document.querySelectorAll<HTMLElement>("[data-scene-nudge], [data-scene-focus]")
  );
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
          scene.setSectionFocus(element.dataset.sceneFocus ?? null);
        } else if (active === element) {
          active = null;
          scene.setSectionNudge(0, 0);
          scene.setSectionFocus(null);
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
