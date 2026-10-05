import type { ViewMode } from "../scene/Camera";

interface ViewToggleHandlers {
  onChange: (mode: ViewMode) => void;
}

const LABELS: Record<Exclude<ViewMode, "fpp">, { label: string; icon: string }> = {
  tpp: { label: "Third person", icon: "#i-orbit" },
  cockpit: { label: "Cockpit", icon: "#i-rocket" }
};
const RETURN_LABEL = { label: "First person", icon: "#i-eye" };

export function initViewToggle(buttons: HTMLButtonElement[], handlers: ViewToggleHandlers): void {
  let mode: ViewMode = "fpp";

  const render = (): void => {
    for (const button of buttons) {
      const buttonMode = button.dataset.view as Exclude<ViewMode, "fpp"> | undefined;
      if (!buttonMode) {
        continue;
      }
      const isActive = mode === buttonMode;
      // While a view is active its button offers the way back to first person.
      const { label, icon } = isActive ? RETURN_LABEL : LABELS[buttonMode];
      const labelSlot = button.querySelector(".view-toggle-label");
      if (labelSlot) {
        labelSlot.textContent = label;
      } else {
        button.textContent = label;
      }
      button.querySelector("use")?.setAttribute("href", icon);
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
