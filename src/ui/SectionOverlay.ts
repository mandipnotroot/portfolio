import type { SpaceScene } from "../scene/Scene";

const FOCUSABLE_SELECTOR = "a[href], button:not([hidden]), [tabindex]";

export function initSectionOverlay(scene: SpaceScene, reducedMotion: boolean): () => void {
  const sections = new Map<string, HTMLElement>();
  for (const section of document.querySelectorAll<HTMLElement>("main.content > section.panel")) {
    sections.set(section.id, section);
  }

  const backdrop = document.querySelector<HTMLElement>(".overlay-backdrop");
  const triggers = document.querySelectorAll<HTMLAnchorElement>(
    '.site-nav a[href^="#"], .scroll-cue[href^="#"]'
  );

  if (sections.size === 0) {
    return () => {};
  }

  document.body.classList.add("sections-gated");

  let openId: string | null = null;
  let lastTrigger: HTMLElement | null = null;

  for (const [id, section] of sections) {
    const heading = section.querySelector<HTMLElement>(".panel-heading h2");
    if (heading && !heading.id) {
      heading.id = `${id}-heading`;
    }
    section.setAttribute("role", "dialog");
    section.setAttribute("aria-modal", "true");
    if (heading) {
      section.setAttribute("aria-labelledby", heading.id);
    }
    section.tabIndex = -1;

    const closeButton = section.querySelector<HTMLButtonElement>(".panel-close");
    if (closeButton) {
      closeButton.hidden = false;
      closeButton.addEventListener("click", () => close());
    }
  }

  const scrollCue = document.querySelector<HTMLAnchorElement>(".scroll-cue");
  if (scrollCue) {
    scrollCue.setAttribute("aria-label", "Open about section");
  }

  function revealPanel(id: string): void {
    const section = sections.get(id);
    if (!section) {
      return;
    }
    section.classList.add("is-open");
    backdrop?.classList.add("is-visible");
    document.body.classList.add("panel-open");

    const focusPanel = (): void => section.focus({ preventScroll: true });
    if (reducedMotion) {
      section.classList.add("is-visible");
      focusPanel();
    } else {
      requestAnimationFrame(() => {
        section.classList.add("is-visible");
        focusPanel();
      });
    }
    scene.suspendRendering();
  }

  function open(id: string, trigger: HTMLElement | null): void {
    if (!sections.has(id)) {
      return;
    }
    if (openId === id) {
      return;
    }
    if (openId !== null) {
      sections.get(openId)?.classList.remove("is-open", "is-visible");
    }
    lastTrigger = trigger ?? (document.activeElement as HTMLElement | null);
    openId = id;
    scene.resumeRendering();
    scene.flyToSection(id);
  }

  function close(): void {
    if (openId === null) {
      return;
    }
    const section = sections.get(openId);
    section?.classList.remove("is-open", "is-visible");
    backdrop?.classList.remove("is-visible");
    document.body.classList.remove("panel-open");
    openId = null;
    scene.resumeRendering();
    scene.returnToCruise();
    lastTrigger?.focus({ preventScroll: true });
    lastTrigger = null;
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (openId === null) {
      return;
    }
    if (event.key === "Escape") {
      close();
      return;
    }
    if (event.key !== "Tab") {
      return;
    }
    const section = sections.get(openId);
    if (!section) {
      return;
    }
    const focusable = Array.from(section.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
    if (focusable.length === 0) {
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const onTriggerClick = (event: MouseEvent): void => {
    const link = event.currentTarget as HTMLAnchorElement;
    const id = link.getAttribute("href")?.slice(1);
    if (!id) {
      return;
    }
    event.preventDefault();
    open(id, link);
  };

  for (const trigger of triggers) {
    trigger.addEventListener("click", onTriggerClick);
  }

  const onDestinationSelect = (id: string): void => open(id, null);
  scene.onDestinationSelect(onDestinationSelect);
  scene.onArrival((id) => revealPanel(id));

  document.addEventListener("keydown", onKeyDown);

  return () => {
    for (const trigger of triggers) {
      trigger.removeEventListener("click", onTriggerClick);
    }
    document.removeEventListener("keydown", onKeyDown);
  };
}
