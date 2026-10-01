import type { SpaceScene } from "../scene/Scene";

type Axis = "throttle" | "yaw";

const AXIS_BY_CONTROL: Record<string, { axis: Axis; value: number }> = {
  boost: { axis: "throttle", value: 1 },
  brake: { axis: "throttle", value: -1 },
  left: { axis: "yaw", value: -1 },
  right: { axis: "yaw", value: 1 }
};

export function initCockpitControls(scene: SpaceScene): void {
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>(".cockpit-control"));
  if (buttons.length === 0) {
    return;
  }

  const pressed = new Set<HTMLButtonElement>();

  const recompute = (axis: Axis): void => {
    let total = 0;
    for (const button of pressed) {
      const def = AXIS_BY_CONTROL[button.dataset.control ?? ""];
      if (def && def.axis === axis) {
        total += def.value;
      }
    }
    const clamped = Math.max(-1, Math.min(1, total));
    if (axis === "throttle") {
      scene.setPilotThrottleButton(clamped);
    } else {
      scene.setPilotYawButton(clamped);
    }
  };

  const setPressed = (button: HTMLButtonElement, isPressed: boolean): void => {
    const def = AXIS_BY_CONTROL[button.dataset.control ?? ""];
    if (!def) {
      return;
    }
    if (isPressed) {
      pressed.add(button);
    } else {
      pressed.delete(button);
    }
    button.classList.toggle("is-active", isPressed);
    recompute(def.axis);
  };

  for (const button of buttons) {
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      // Capture is a nice-to-have (keeps the press "on" if the pointer drifts
      // off the button before release); a browser that refuses it must never
      // stop the control from actually activating.
      try {
        button.setPointerCapture(event.pointerId);
      } catch {
        // Ignored: setPressed still runs below regardless.
      }
      setPressed(button, true);
    });
    button.addEventListener("pointerup", () => setPressed(button, false));
    button.addEventListener("pointercancel", () => setPressed(button, false));
    button.addEventListener("keydown", (event) => {
      if ((event.key === "Enter" || event.key === " ") && !event.repeat) {
        event.preventDefault();
        setPressed(button, true);
      }
    });
    button.addEventListener("keyup", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        setPressed(button, false);
      }
    });
    button.addEventListener("blur", () => setPressed(button, false));
  }

  // Safety net: if a pointerup/cancel is ever missed on the button itself
  // (capture lost mid-gesture, pointer leaving the window, and the like),
  // release everything on the next window-level pointer-up so a control can
  // never get stuck "on".
  const releaseAll = (): void => {
    for (const button of Array.from(pressed)) {
      setPressed(button, false);
    }
  };
  window.addEventListener("pointerup", releaseAll);
  window.addEventListener("pointercancel", releaseAll);
  window.addEventListener("blur", releaseAll);
}
