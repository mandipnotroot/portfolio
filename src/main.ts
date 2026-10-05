import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "./styles.css";
import { initCtf } from "./ui/Ctf";
import { initCVButton } from "./ui/CVButton";
import { initParallax } from "./ui/Parallax";
import { initScrollReveal } from "./ui/ScrollReveal";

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

function scrollToSection(id: string, reducedMotion: boolean): void {
  const section = document.getElementById(id);
  if (!section) {
    return;
  }
  section.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  section.focus({ preventScroll: true });
}

async function mountScene(canvas: HTMLCanvasElement, reducedMotion: boolean): Promise<() => void> {
  // Three.js and the scene are the bulk of the JavaScript. Loading them as a
  // separate chunk lets the content, fonts, and reveals start first, and
  // devices without WebGL never download them at all.
  const [{ SpaceScene }, { initCockpitControls }, { initHeroFocal }, { initSceneNudge }, { initViewToggle }] =
    await Promise.all([
      import("./scene/Scene"),
      import("./ui/CockpitControls"),
      import("./ui/HeroFocal"),
      import("./ui/SceneNudge"),
      import("./ui/ViewToggle")
    ]);

  const scene = new SpaceScene(canvas);
  scene.start();

  const viewToggles = Array.from(document.querySelectorAll<HTMLButtonElement>(".view-toggle"));
  if (viewToggles.length > 0) {
    for (const button of viewToggles) {
      button.hidden = false;
    }
    initViewToggle(viewToggles, {
      onChange: (mode) => scene.setViewMode(mode)
    });
  }

  initCockpitControls(scene);
  scene.onDestinationSelect((id) => scrollToSection(id, reducedMotion));

  const disposeNudge = initSceneNudge(scene);
  const hero = document.querySelector<HTMLElement>(".hero");
  const heroTitle = document.querySelector<HTMLElement>(".hero-title");
  const disposeHeroFocal = hero && heroTitle ? initHeroFocal(scene, hero, heroTitle) : () => {};

  return () => {
    disposeNudge();
    disposeHeroFocal();
    scene.dispose();
  };
}

function useStaticBackground(canvas: HTMLCanvasElement | null): void {
  document.body.classList.add("no-webgl");
  if (canvas) {
    canvas.style.display = "none";
  }
}

function bootstrap(): void {
  const canvas = document.getElementById("scene") as HTMLCanvasElement | null;
  const cvLink = document.querySelector<HTMLAnchorElement>(".cv-link");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (cvLink) {
    initCVButton(cvLink, reducedMotion);
  }
  initScrollReveal(reducedMotion);
  const disposeParallax = initParallax(reducedMotion);
  const disposeCtf = initCtf(reducedMotion);

  let disposeScene: () => void = () => {};
  if (canvas && isWebGLAvailable()) {
    mountScene(canvas, reducedMotion)
      .then((dispose) => {
        disposeScene = dispose;
      })
      .catch(() => useStaticBackground(canvas));
  } else {
    useStaticBackground(canvas);
  }

  window.addEventListener(
    "pagehide",
    () => {
      disposeParallax();
      disposeCtf();
      disposeScene();
    },
    { once: true }
  );
}

bootstrap();
