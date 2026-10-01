import type { ViewMode } from "../scene/Camera";

interface ViewToggleHandlers {
  onChange: (mode: ViewMode) => void;
}

export function initViewToggle(button: HTMLButtonElement, handlers: ViewToggleHandlers): void {
  let mode: ViewMode = "fpp";

  const render = (): void => {
    const isFpp = mode === "fpp";
    button.textContent = isFpp ? "THIRD PERSON VIEW" : "FIRST PERSON VIEW";
    button.setAttribute("aria-pressed", isFpp ? "false" : "true");
  };

  render();

  button.addEventListener("click", () => {
    mode = mode === "fpp" ? "tpp" : "fpp";
    render();
    handlers.onChange(mode);
  });
}
