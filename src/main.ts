import "@fontsource/anton/latin-400.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "./styles.css";
import { SpaceScene } from "./scene/Scene";
import { initCockpitControls } from "./ui/CockpitControls";
import { initCVButton } from "./ui/CVButton";
import { initHeroFocal } from "./ui/HeroFocal";
import { initParallax } from "./ui/Parallax";
import { initSceneNudge } from "./ui/SceneNudge";
import { initScrollReveal } from "./ui/ScrollReveal";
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

function scrollToSection(id: string, reducedMotion: boolean): void {
  const section = document.getElementById(id);
  if (!section) {
    return;
  }
  section.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  section.focus({ preventScroll: true });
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

  if (!canvas || !isWebGLAvailable()) {
    document.body.classList.add("no-webgl");
    if (canvas) {
      canvas.style.display = "none";
    }
    return;
  }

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

  window.addEventListener(
    "pagehide",
    () => {
      disposeParallax();
      disposeNudge();
      disposeHeroFocal();
      scene.dispose();
    },
    { once: true }
  );
}

bootstrap();
