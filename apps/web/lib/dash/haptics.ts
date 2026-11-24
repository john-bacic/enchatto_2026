// Chatto Dash's buzzes. In the iPhone app the page asks the app for them (DashHaptics in
// apps/ios/Views/DashGameView.swift), which has the phone's Taptic Engine and a feel for each moment. A browser
// that can vibrate (Android) gets a plain buzz for the big moments only; iOS Safari has none.

export type Haptic =
  | "count"
  | "go"
  | "jump"
  | "dive"
  | "land"
  | "bounce"
  | "hit"
  | "fall"
  | "checkpoint"
  | "finish";

const VIBRATE: Partial<Record<Haptic, number | number[]>> = {
  go: 50,
  hit: 40,
  fall: [30, 50, 60],
  finish: [40, 60, 40, 60, 90],
};

type Handler = { postMessage(message: unknown): void };

function app(): Handler | undefined {
  return (
    window as unknown as {
      webkit?: { messageHandlers?: Record<string, Handler> };
    }
  ).webkit?.messageHandlers?.enchattoHaptic;
}

export function haptic(kind: Haptic) {
  if (typeof window === "undefined") return;
  const native = app();
  if (native) {
    native.postMessage(kind);
    return;
  }
  const pattern = VIBRATE[kind];
  // A browser refuses a buzz before the first tap, and says so in the console
  if (pattern !== undefined && navigator.userActivation?.hasBeenActive)
    navigator.vibrate?.(pattern);
}
