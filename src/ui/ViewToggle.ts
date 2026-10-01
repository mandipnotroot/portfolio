import type { ViewMode } from "../scene/Camera";

interface ViewToggleHandlers {
  onChange: (mode: ViewMode) => void;
}

const LABELS: Record<Exclude<ViewMode, "fpp">, string> = {
  tpp: "THIRD PERSON VIEW",
  cockpit: "COCKPIT VIEW"
};

export function initViewToggle(buttons: HTMLButtonElement[], handlers: ViewToggleHandlers): void {
  let mode: ViewMode = "fpp";

  const render = (): void => {
    for (const button of buttons) {
      const buttonMode = button.dataset.view as Exclude<ViewMode, "fpp"> | undefined;
      if (!buttonMode) {
        continue;
      }
      const isActive = mode === buttonMode;
      button.textContent = isActive ? "FIRST PERSON VIEW" : LABELS[buttonMode];
      button.setAttribute("aria-pressed", isActive ? "true" : "false");
    }
    document.body.classList.toggle("cockpit-active", mode === "cockpit");
    document.body.classList.toggle("alt-view-active", mode !== "fpp");
  };

  render();

  for (const button of buttons) {
    button.addEventListener("click", () => {
      const buttonMode = button.dataset.view as Exclude<ViewMode, "fpp"> | undefined;
      if (!buttonMode) {
        return;
      }
      mode = mode === buttonMode ? "fpp" : buttonMode;
      render();
      handlers.onChange(mode);
    });
  }
}
