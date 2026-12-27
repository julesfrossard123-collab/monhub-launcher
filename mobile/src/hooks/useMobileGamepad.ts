import { useEffect, useRef, useState } from "react";

export interface MobileGamepadCallbacks {
  disabled?: boolean;
  onNextTab?: () => void;
  onPrevTab?: () => void;
  onBack?: () => void;
  onActionY?: () => void;
  onSeekDelta?: (secs: number) => void;
  onPlayPause?: () => void;
  playerActive?: boolean;
}

type Direction = "up" | "down" | "left" | "right";

function getFocusableElements(): HTMLElement[] {
  const modal = document.querySelector<HTMLElement>('[data-gamepad-modal="true"]');
  const scope: ParentNode = modal || document;
  return Array.from(scope.querySelectorAll<HTMLElement>('[data-focusable="true"]')).filter(
    (el) => {
      if ((el as HTMLButtonElement).disabled) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }
  );
}

function moveSpatialFocus(dir: Direction) {
  const candidates = getFocusableElements();
  if (candidates.length === 0) return;

  const active = document.activeElement as HTMLElement | null;
  const current =
    active && candidates.includes(active)
      ? active
      : candidates.find((el) => el.dataset.gamepadFocused === "true") || null;

  if (!current) {
    focusEl(candidates[0]);
    return;
  }

  const cr = current.getBoundingClientRect();
  const cx = cr.left + cr.width / 2;
  const cy = cr.top + cr.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of candidates) {
    if (el === current) continue;
    const r = el.getBoundingClientRect();
    const ex = r.left + r.width / 2;
    const ey = r.top + r.height / 2;
    const dx = ex - cx;
    const dy = ey - cy;

    let primary = 0;
    let ortho = 0;
    if (dir === "right") {
      if (dx <= 6) continue;
      primary = dx;
      ortho = Math.abs(dy);
    } else if (dir === "left") {
      if (dx >= -6) continue;
      primary = -dx;
      ortho = Math.abs(dy);
    } else if (dir === "down") {
      if (dy <= 6) continue;
      primary = dy;
      ortho = Math.abs(dx);
    } else {
      if (dy >= -6) continue;
      primary = -dy;
      ortho = Math.abs(dx);
    }

    const score = primary + ortho * 2.2;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  if (best) {
    focusEl(best);
  }
}

function focusEl(el: HTMLElement) {
  document
    .querySelectorAll<HTMLElement>('[data-gamepad-focused="true"]')
    .forEach((n) => delete n.dataset.gamepadFocused);
  el.dataset.gamepadFocused = "true";
  el.focus({ preventScroll: true });
  el.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
}

export function useMobileGamepad(callbacks: MobileGamepadCallbacks) {
  const [connected, setConnected] = useState(false);
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;

  useEffect(() => {
    const hideGamepadRingOnTouch = () => {
      document.body.classList.remove("gamepad-active");
    };
    window.addEventListener("touchstart", hideGamepadRingOnTouch, { passive: true });
    window.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch" || e.pointerType === "mouse") {
        document.body.classList.remove("gamepad-active");
      }
    });

    const onConnected = () => setConnected(true);
    const onDisconnected = () => {
      const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
      setConnected(pads.length > 0);
      if (pads.length === 0) document.body.classList.remove("gamepad-active");
    };
    window.addEventListener("gamepadconnected", onConnected);
    window.addEventListener("gamepaddisconnected", onDisconnected);

    let rafId = 0;
    const prevButtons = new Map<number, boolean>();
    let lastDirTime = 0;

    const activateGamepadMode = () => {
      if (!document.body.classList.contains("gamepad-active")) {
        document.body.classList.add("gamepad-active");
      }
    };

    const tick = () => {
      rafId = requestAnimationFrame(tick);
      if (cbRef.current.disabled) return;
      if (!navigator.getGamepads) return;

      const pads = navigator.getGamepads();
      let pad: Gamepad | null = null;
      for (const p of pads) {
        if (p && p.connected) {
          pad = p;
          break;
        }
      }
      if (!pad) return;
      if (!connected) setConnected(true);

      const isPressed = (idx: number) => Boolean(pad?.buttons[idx]?.pressed);
      const justPressed = (idx: number) => {
        const cur = isPressed(idx);
        const prev = prevButtons.get(idx) ?? false;
        prevButtons.set(idx, cur);
        return cur && !prev;
      };

      const now = performance.now();
      const axX = pad.axes[0] ?? 0;
      const axY = pad.axes[1] ?? 0;

      // Directional D-Pad (12..15) or Left Stick
      let dir: Direction | null = null;
      if (isPressed(12) || axY < -0.55) dir = "up";
      else if (isPressed(13) || axY > 0.55) dir = "down";
      else if (isPressed(14) || axX < -0.55) dir = "left";
      else if (isPressed(15) || axX > 0.55) dir = "right";

      if (dir && now - lastDirTime > 180) {
        lastDirTime = now;
        activateGamepadMode();
        if (cbRef.current.playerActive && !document.querySelector('[data-gamepad-sheet="true"]')) {
          if (dir === "right") cbRef.current.onSeekDelta?.(10);
          else if (dir === "left") cbRef.current.onSeekDelta?.(-10);
          else moveSpatialFocus(dir);
        } else {
          moveSpatialFocus(dir);
        }
      }

      // A / Cross (button 0)
      if (justPressed(0)) {
        activateGamepadMode();
        const hasSheet = Boolean(document.querySelector('[data-gamepad-sheet="true"]'));
        if (cbRef.current.playerActive && !hasSheet) {
          const active = document.activeElement as HTMLElement | null;
          if (active && active.dataset.focusable === "true") {
            active.click();
          } else {
            cbRef.current.onPlayPause?.();
          }
        } else {
          const active =
            (document.activeElement as HTMLElement | null)?.dataset.focusable === "true"
              ? (document.activeElement as HTMLElement)
              : document.querySelector<HTMLElement>('[data-gamepad-focused="true"]');
          if (active) active.click();
          else {
            const first = getFocusableElements()[0];
            if (first) focusEl(first);
          }
        }
      }

      // B / Circle (button 1) -> Back / Close player
      if (justPressed(1)) {
        activateGamepadMode();
        cbRef.current.onBack?.();
      }

      // Y / Triangle (button 3) -> Quality/Audio sheet or Search
      if (justPressed(3)) {
        activateGamepadMode();
        cbRef.current.onActionY?.();
      }

      // LB / RB (buttons 4, 5)
      if (justPressed(4)) {
        activateGamepadMode();
        if (cbRef.current.playerActive) cbRef.current.onSeekDelta?.(-10);
        else cbRef.current.onPrevTab?.();
      }
      if (justPressed(5)) {
        activateGamepadMode();
        if (cbRef.current.playerActive) cbRef.current.onSeekDelta?.(10);
        else cbRef.current.onNextTab?.();
      }

      // LT / RT (buttons 6, 7) -> +-30s seek inside player
      if (justPressed(6) && cbRef.current.playerActive) {
        activateGamepadMode();
        cbRef.current.onSeekDelta?.(-30);
      }
      if (justPressed(7) && cbRef.current.playerActive) {
        activateGamepadMode();
        cbRef.current.onSeekDelta?.(30);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("touchstart", hideGamepadRingOnTouch);
      window.removeEventListener("gamepadconnected", onConnected);
      window.removeEventListener("gamepaddisconnected", onDisconnected);
    };
  }, [connected]);

  return { connected };
}
