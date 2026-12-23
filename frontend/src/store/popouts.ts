// The tools that are out in a desktop window of their own (plans/MULTI_WINDOW_PLAN.md step 4). Eager and tiny: a
// frame asks whether it is out and draws itself there; everything that opens, mirrors and closes a window is the
// lazy host (lib/popout/host), loaded on the first click. Session state, never saved.

import { useSyncExternalStore } from "react";

import { onLoadFailure, runLazy } from "../lib/runLazy";

export interface PopOut {
  win: Window;
  doc: Document;
  /** Where the frame's host element stands while out. */
  body: HTMLElement;
  /** Bring the content back and close the window. */
  close: () => void;
  /** Run once the content is back in the main window (a layout window that was docked docks again). */
  onBack?: () => void;
  /** The frame host standing in the window now (a floating frame that hands over to another must not close it). */
  holder?: HTMLElement;
}

const out = new Map<string, PopOut>();
const subs = new Set<() => void>();
let unsupported = typeof window === "undefined" || typeof window.open !== "function" || "pywebview" in window;

/** The layout's one-of-a-kind windows that can go out: Style, Data and Analysis (the pop-out id is the ref). */
export const isSingleWindow = (ref: string): boolean => ref === "style" || ref === "data" || ref === "analysis";

export const popOutOf = (id: string): PopOut | undefined => out.get(id);

export function setPopOut(id: string, p: PopOut | null): void {
  if (p) out.set(id, p);
  else out.delete(id);
  for (const s of subs) s();
}

/** Whether this id is out, live (undefined when it is not). */
export function usePopOut(id: string | undefined): PopOut | undefined {
  return useSyncExternalStore(
    (l) => (subs.add(l), () => void subs.delete(l)),
    () => (id ? out.get(id) : undefined),
    () => undefined,
  );
}

/** False where no second window can be opened (known after a failed try, or on a shell without `window.open`). */
export const canPopOut = (): boolean => !unsupported;
export function markPopOutUnsupported(): void {
  unsupported = true;
  for (const s of subs) s();
}
/** `canPopOut`, live: the button goes once a try has failed. */
export const useCanPopOut = (): boolean =>
  useSyncExternalStore((l) => (subs.add(l), () => void subs.delete(l)), canPopOut, () => false);

/** Move a tool out, or bring it back; the first call loads the host. */
export function togglePopOut(id: string, title: string, onBack?: () => void): void {
  const p = out.get(id);
  if (p) p.close();
  else void runLazy("Opening window…", () => import("../components/overlays/popOutHost")).then((m) => m.openPopOut(id, title, onBack), onLoadFailure);
}
