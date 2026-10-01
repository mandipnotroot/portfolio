import "@fontsource/space-grotesk/400.css";
import "@fontsource/space-grotesk/500.css";
import "@fontsource/space-grotesk/600.css";
import "./styles.css";
import { SpaceScene } from "./scene/Scene";
import { initCVButton } from "./ui/CVButton";
import { initScrollReveal } from "./ui/ScrollReveal";
import { initSectionOverlay } from "./ui/SectionOverlay";
import { initViewToggle } from "./ui/ViewToggle";

function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl2") || canvas.getContext("webgl"))
    );
  } catch {
    return false;
  }
}

function bootstrap(): void {
  const canvas = document.getElementById("scene") as HTMLCanvasElement | null;
  const cvLink = document.querySelector<HTMLAnchorElement>(".cv-link");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (cvLink) {
    initCVButton(cvLink, reducedMotion);
  }

  if (!canvas || !isWebGLAvailable()) {
    document.body.classList.add("no-webgl");
    if (canvas) {
      canvas.style.display = "none";
    }
    initScrollReveal(".reveal", reducedMotion);
    return;
  }

  const scene = new SpaceScene(canvas);
  scene.start();

  const viewToggle = document.querySelector<HTMLButtonElement>(".view-toggle");
  if (viewToggle) {
    viewToggle.hidden = false;
    initViewToggle(viewToggle, {
      onChange: (mode) => scene.setViewMode(mode)
    });
  }

  const disposeSectionOverlay = initSectionOverlay(scene, reducedMotion);

  window.addEventListener(
    "pagehide",
    () => {
      disposeSectionOverlay();
      scene.dispose();
    },
    { once: true }
  );
}

bootstrap();
