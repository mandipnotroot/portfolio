import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "./styles.css";
import { initAutoScroll } from "./ui/AutoScroll";
import { initCtf } from "./ui/Ctf";
import { initCVButton } from "./ui/CVButton";
import { initParallax } from "./ui/Parallax";
import { initScrollReveal } from "./ui/ScrollReveal";
import { initTerminal } from "./ui/Terminal";
import { initTopbar } from "./ui/Topbar";

function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    // The renderer requires WebGL 2. Release this probe context immediately.
    const context = canvas.getContext("webgl2");
    context?.getExtension("WEBGL_lose_context")?.loseContext();
    return context !== null;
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
  const [{ SpaceScene }, { initCockpitControls }, { initSceneNudge }, { initViewToggle }] = await Promise.all([
    import("./scene/Scene"),
    import("./ui/CockpitControls"),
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

  const disposeCockpitControls = initCockpitControls(scene);
  scene.onDestinationSelect((id) => scrollToSection(id, reducedMotion));

  const disposeNudge = initSceneNudge(scene);

  return () => {
    disposeCockpitControls();
    disposeNudge();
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
  const disposeTopbar = initTopbar();
  const disposeTerminal = initTerminal(reducedMotion);
  const disposeAutoScroll = initAutoScroll(reducedMotion);

  const globe = document.querySelector<HTMLElement>(".location");
  let disposeGlobe: () => void = () => {};
  let globeObserver: IntersectionObserver | null = null;
  if (globe) {
    const loadGlobe = (): void => {
      globeObserver?.disconnect();
      import("./ui/Globe").then(({ initGlobe }) => {
        if (!disposed) disposeGlobe = initGlobe(globe, reducedMotion);
      });
    };
    if ("IntersectionObserver" in window) {
      globeObserver = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadGlobe();
      }, { rootMargin: "300px" });
      globeObserver.observe(globe);
    } else {
      loadGlobe();
    }
  }

  let disposeScene: () => void = () => {};
  let disposed = false;
  if (canvas && isWebGLAvailable()) {
    mountScene(canvas, reducedMotion)
      .then((dispose) => {
        if (disposed) dispose();
        else disposeScene = dispose;
      })
      .catch(() => useStaticBackground(canvas));
  } else {
    useStaticBackground(canvas);
  }

  window.addEventListener(
    "pagehide",
    (event) => {
      // A back/forward cache restore keeps the same DOM and module instance.
      if (event.persisted) return;
      disposed = true;
      disposeParallax();
      disposeCtf();
      disposeTopbar();
      disposeTerminal();
      disposeAutoScroll();
      globeObserver?.disconnect();
      disposeGlobe();
      disposeScene();
    }
  );
}

bootstrap();
