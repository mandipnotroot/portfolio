interface ParallaxLayer {
  element: HTMLElement;
  host: HTMLElement;
  factor: number;
  top: number;
  bottom: number;
  last: number;
}

/**
 * Slow vertical drift for `[data-parallax]` layers, relative to their parent
 * section. Positions are measured only on resize; the scroll path reads
 * `scrollY` and writes transforms, at most once per animation frame.
 */
export function initParallax(reducedMotion: boolean): () => void {
  if (reducedMotion) {
    return () => {};
  }

  const layers: ParallaxLayer[] = [];
  for (const element of document.querySelectorAll<HTMLElement>("[data-parallax]")) {
    const host = element.closest<HTMLElement>("section") ?? element.parentElement;
    const factor = Number.parseFloat(element.dataset.parallax ?? "");
    if (host && Number.isFinite(factor)) {
      layers.push({ element, host, factor, top: 0, bottom: 0, last: Number.NaN });
    }
  }
  if (layers.length === 0) {
    return () => {};
  }

  let viewportHeight = window.innerHeight;
  let frameId: number | null = null;
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  const measure = (): void => {
    viewportHeight = window.innerHeight;
    const scrollY = window.scrollY;
    for (const layer of layers) {
      const rect = layer.host.getBoundingClientRect();
      layer.top = rect.top + scrollY;
      layer.bottom = layer.top + rect.height;
    }
  };

  const update = (): void => {
    frameId = null;
    const scrollY = window.scrollY;
    for (const layer of layers) {
      if (motionQuery.matches || scrollY + viewportHeight < layer.top || scrollY > layer.bottom) {
        // Off screen: drop the transform so the browser can release the
        // layer's compositing memory until it is needed again.
        if (!Number.isNaN(layer.last)) {
          layer.last = Number.NaN;
          layer.element.style.transform = "";
        }
        continue;
      }
      const center = (layer.top + layer.bottom) / 2;
      const offset = Math.round((scrollY + viewportHeight / 2 - center) * layer.factor * 10) / 10;
      if (offset !== layer.last) {
        layer.last = offset;
        layer.element.style.transform = `translate3d(0, ${offset}px, 0)`;
      }
    }
  };

  const schedule = (): void => {
    if (frameId === null) {
      frameId = requestAnimationFrame(update);
    }
  };

  const remeasure = (): void => {
    measure();
    schedule();
  };

  const resizeObserver = new ResizeObserver(remeasure);
  resizeObserver.observe(document.body);
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", remeasure);
  motionQuery.addEventListener("change", schedule);
  remeasure();

  return () => {
    resizeObserver.disconnect();
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", remeasure);
    motionQuery.removeEventListener("change", schedule);
    if (frameId !== null) {
      cancelAnimationFrame(frameId);
    }
  };
}
