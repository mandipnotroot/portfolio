import type { SpaceScene } from "../scene/Scene";

type Axis = "throttle" | "yaw";

const AXIS_BY_CONTROL: Record<string, { axis: Axis; value: number }> = {
  boost: { axis: "throttle", value: 1 },
  brake: { axis: "throttle", value: -1 },
  left: { axis: "yaw", value: -1 },
  right: { axis: "yaw", value: 1 }
};

export function initCockpitControls(scene: SpaceScene): () => void {
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>(".cockpit-control"));
  if (buttons.length === 0) {
    return () => {};
  }

  const pressed = new Set<HTMLButtonElement>();
  const pointers = new Map<number, HTMLButtonElement>();
  const keyboardPressed = new Set<HTMLButtonElement>();
  const controller = new AbortController();
  const options = { signal: controller.signal };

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

  const releasePointer = (event: PointerEvent): void => {
    const button = pointers.get(event.pointerId);
    if (!button) return;
    pointers.delete(event.pointerId);
    setPressed(button, keyboardPressed.has(button) || Array.from(pointers.values()).includes(button));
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
      pointers.set(event.pointerId, button);
      setPressed(button, true);
    }, options);
    button.addEventListener("lostpointercapture", releasePointer, options);
    button.addEventListener("keydown", (event) => {
      if ((event.key === "Enter" || event.key === " ") && !event.repeat) {
        event.preventDefault();
        keyboardPressed.add(button);
        setPressed(button, true);
      }
    }, options);
    button.addEventListener("keyup", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        keyboardPressed.delete(button);
        setPressed(button, Array.from(pointers.values()).includes(button));
      }
    }, options);
    button.addEventListener("blur", () => {
      keyboardPressed.delete(button);
      setPressed(button, Array.from(pointers.values()).includes(button));
    }, options);
  }

  // Each finger releases only its own control so steering and thrust combine.
  const releaseAll = (): void => {
    pointers.clear();
    keyboardPressed.clear();
    for (const button of Array.from(pressed)) {
      setPressed(button, false);
    }
  };
  window.addEventListener("pointerup", releasePointer, options);
  window.addEventListener("pointercancel", releasePointer, options);
  window.addEventListener("blur", releaseAll, options);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) releaseAll();
  }, options);

  return () => {
    controller.abort();
    releaseAll();
  };
}
