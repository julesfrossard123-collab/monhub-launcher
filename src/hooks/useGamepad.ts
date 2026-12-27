import { useEffect, useRef, useState } from "react";

type Direction = "up" | "down" | "left" | "right";

interface UseGamepadOptions {
  onNextTab: () => void;
  onPrevTab: () => void;
  onRefresh: () => void;
  onLaunchOpera: () => void;
  onBack?: () => void;
}

export interface GamepadStatus {
  connected: boolean;
  name: string | null;
  lastAction: string | null;
}

const DEADZONE = 0.35;
const INITIAL_REPEAT_MS = 260;
const REPEAT_INTERVAL_MS = 110;

function getFocusableElements(): HTMLElement[] {
  const modal = document.querySelector<HTMLElement>("[data-gamepad-modal='true']");
  const root: ParentNode = modal || document;
  const selector =
    '[data-gamepad-focusable="true"], button:not(:disabled), input:not(:disabled), [tabindex="0"]';
  const nodes = Array.from(root.querySelectorAll<HTMLElement>(selector));

  return nodes.filter((el) => {
    if (el.getAttribute("data-gamepad-ignore") === "true") return false;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;
    const style = window.getComputedStyle(el);
    return style.visibility !== "hidden" && style.display !== "none";
  });
}

function focusElement(el: HTMLElement) {
  document
    .querySelectorAll<HTMLElement>("[data-gamepad-focused='true']")
    .forEach((prev) => prev.removeAttribute("data-gamepad-focused"));
  el.setAttribute("data-gamepad-focused", "true");
  el.focus({ preventScroll: true });
  el.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
}

function navigateSpatially(direction: Direction) {
  const candidates = getFocusableElements();
  if (candidates.length === 0) return;

  const active =
    (document.querySelector<HTMLElement>("[data-gamepad-focused='true']") ||
      (document.activeElement as HTMLElement | null)) ??
    null;

  if (!active || !candidates.includes(active)) {
    const preferred =
      candidates.find((c) => c.getAttribute("data-gamepad-focusable") === "true") ||
      candidates[0];
    focusElement(preferred);
    return;
  }

  const currentRect = active.getBoundingClientRect();
  const cx = currentRect.left + currentRect.width / 2;
  const cy = currentRect.top + currentRect.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of candidates) {
    if (el === active) continue;
    const r = el.getBoundingClientRect();
    const tx = r.left + r.width / 2;
    const ty = r.top + r.height / 2;
    const dx = tx - cx;
    const dy = ty - cy;

    let primary = 0;
    let secondary = 0;

    if (direction === "right") {
      if (dx <= 6) continue;
      primary = dx;
      secondary = Math.abs(dy);
    } else if (direction === "left") {
      if (dx >= -6) continue;
      primary = -dx;
      secondary = Math.abs(dy);
    } else if (direction === "down") {
      if (dy <= 6) continue;
      primary = dy;
      secondary = Math.abs(dx);
    } else if (direction === "up") {
      if (dy >= -6) continue;
      primary = -dy;
      secondary = Math.abs(dx);
    }

    const score = primary + secondary * 2.2;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  if (best) {
    focusElement(best);
  }
}

function readDirection(pad: Gamepad): Direction | null {
  // Standard D-Pad buttons
  if (pad.buttons[12]?.pressed) return "up";
  if (pad.buttons[13]?.pressed) return "down";
  if (pad.buttons[14]?.pressed) return "left";
  if (pad.buttons[15]?.pressed) return "right";

  // Left stick (axes 0, 1)
  const lx = pad.axes[0] ?? 0;
  const ly = pad.axes[1] ?? 0;
  if (Math.abs(lx) > DEADZONE || Math.abs(ly) > DEADZONE) {
    if (Math.abs(lx) > Math.abs(ly)) {
      return lx < 0 ? "left" : "right";
    }
    return ly < 0 ? "up" : "down";
  }

  // Right stick fallback (axes 2, 3)
  const rx = pad.axes[2] ?? 0;
  const ry = pad.axes[3] ?? 0;
  if (Math.abs(rx) > DEADZONE + 0.15 || Math.abs(ry) > DEADZONE + 0.15) {
    if (Math.abs(rx) > Math.abs(ry)) {
      return rx < 0 ? "left" : "right";
    }
    return ry < 0 ? "up" : "down";
  }

  // DirectInput POV Hat fallback (axes 9 on some Bluetooth Xbox/HID mappings)
  if (pad.mapping !== "standard" && pad.axes.length > 9) {
    const hat = pad.axes[9];
    if (hat >= -1.05 && hat <= 1.05) {
      if (Math.abs(hat - -1) < 0.15) return "up";
      if (Math.abs(hat - -0.43) < 0.15) return "right";
      if (Math.abs(hat - 0.14) < 0.15) return "down";
      if (Math.abs(hat - 0.71) < 0.15) return "left";
    }
  }

  return null;
}

export function useGamepad(options: UseGamepadOptions): GamepadStatus {
  const [status, setStatus] = useState<GamepadStatus>({
    connected: false,
    name: null,
    lastAction: null,
  });
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    let rafId = 0;
    let loopRunning = false;
    const prevButtonsByPad: Record<number, Record<number, boolean>> = {};
    let heldDirection: Direction | null = null;
    let nextRepeatTime = 0;
    let connectedNamesKey = "";

    const markGamepadMode = (actionLabel?: string) => {
      document.body.classList.add("gamepad-active");
      if (actionLabel) {
        setStatus((prev) => ({ ...prev, lastAction: actionLabel }));
      }
    };

    const clearGamepadMode = () => {
      document.body.classList.remove("gamepad-active");
      document
        .querySelectorAll<HTMLElement>("[data-gamepad-focused='true']")
        .forEach((el) => el.removeAttribute("data-gamepad-focused"));
    };

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      loopRunning = false;
      heldDirection = null;
    };

    const syncConnection = () => {
      const rawPads = navigator.getGamepads ? Array.from(navigator.getGamepads()) : [];
      const connectedPads = rawPads.filter((p): p is Gamepad => Boolean(p && p.connected));
      const key = connectedPads.map((p) => `${p.index}:${p.id}`).join("|");
      if (key !== connectedNamesKey) {
        connectedNamesKey = key;
        setStatus((prev) => ({
          ...prev,
          connected: connectedPads.length > 0,
          name: connectedPads[0]?.id ?? null,
        }));
      }
      return connectedPads;
    };

    const triggerButton = (index: number) => {
      const opts = optionsRef.current;

      if (index === 0) {
        markGamepadMode("A");
        const active =
          (document.querySelector<HTMLElement>("[data-gamepad-focused='true']") ||
            (document.activeElement as HTMLElement | null)) ??
          null;
        if (active && active !== document.body) {
          active.click();
        } else {
          const first = getFocusableElements()[0];
          if (first) focusElement(first);
        }
      } else if (index === 1) {
        markGamepadMode("B");
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        opts.onBack?.();
      } else if (index === 2) {
        markGamepadMode("X");
        opts.onRefresh();
      } else if (index === 3) {
        markGamepadMode("Y");
        opts.onLaunchOpera();
      } else if (index === 4) {
        markGamepadMode("LB");
        opts.onPrevTab();
      } else if (index === 5) {
        markGamepadMode("RB");
        opts.onNextTab();
      }
    };

    const poll = (now: number) => {
      if (document.hidden) {
        stopLoop();
        return;
      }

      const connectedPads = syncConnection();
      if (connectedPads.length === 0) {
        // Zero CPU when no gamepad is connected — will wake immediately on `gamepadconnected`
        stopLoop();
        return;
      }

      let activeDirection: Direction | null = null;

      for (const pad of connectedPads) {
        if (!prevButtonsByPad[pad.index]) {
          prevButtonsByPad[pad.index] = {};
        }
        const prevButtons = prevButtonsByPad[pad.index];

        for (const btnIdx of [0, 1, 2, 3, 4, 5]) {
          const btn = pad.buttons[btnIdx];
          const pressed = Boolean(btn && (btn.pressed || btn.value > 0.5));
          if (pressed && !prevButtons[btnIdx]) {
            triggerButton(btnIdx);
          }
          prevButtons[btnIdx] = pressed;
        }

        if (!activeDirection) {
          activeDirection = readDirection(pad);
        }
      }

      if (activeDirection) {
        if (activeDirection !== heldDirection) {
          markGamepadMode(activeDirection);
          navigateSpatially(activeDirection);
          heldDirection = activeDirection;
          nextRepeatTime = now + INITIAL_REPEAT_MS;
        } else if (now >= nextRepeatTime) {
          markGamepadMode(activeDirection);
          navigateSpatially(activeDirection);
          nextRepeatTime = now + REPEAT_INTERVAL_MS;
        }
      } else {
        heldDirection = null;
      }

      rafId = requestAnimationFrame(poll);
    };

    const startLoopIfNeeded = () => {
      if (loopRunning || document.hidden) return;
      const pads = syncConnection();
      if (pads.length > 0) {
        loopRunning = true;
        rafId = requestAnimationFrame(poll);
      }
    };

    const handleConnect = () => startLoopIfNeeded();
    const handleDisconnect = () => {
      const pads = syncConnection();
      if (pads.length === 0) stopLoop();
    };
    const handleVisibility = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        startLoopIfNeeded();
      }
    };

    window.addEventListener("gamepadconnected", handleConnect);
    window.addEventListener("gamepaddisconnected", handleDisconnect);
    window.addEventListener("mousemove", clearGamepadMode, { passive: true });
    document.addEventListener("visibilitychange", handleVisibility);
    startLoopIfNeeded();

    return () => {
      stopLoop();
      window.removeEventListener("gamepadconnected", handleConnect);
      window.removeEventListener("gamepaddisconnected", handleDisconnect);
      window.removeEventListener("mousemove", clearGamepadMode);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  return status;
}
