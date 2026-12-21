// The reflectometry workspace as a window of the window layout. Session state
// only (like store/originReviewWindow): whether its tool window is mounted.
// One window; a second request raises it. Classic layout shows the same
// workspace as a Stage tab instead, and `showReflWorkspace` is the one call
// that asks for it in either layout.

import { useSyncExternalStore } from "react";

import { useApp } from "./useApp";

/** The workspace's tool-window id: an entry of lib/windowLayout/toolCatalog LAYOUT_TOOLS. */
export const REFL_WORKSPACE_TOOL = "refl-workspace";

let open = false;
const listeners = new Set<() => void>();
const set = (next: boolean): void => {
  if (next === open) return;
  open = next;
  listeners.forEach((l) => l());
};

/** Mark the window open; whether it already was is returned. */
export function showReflWindow(): { existed: boolean } {
  const existed = open;
  set(true);
  return { existed };
}
export const closeReflWindow = (): void => set(false);
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
export const useReflWindowOpen = (): boolean => useSyncExternalStore(subscribe, () => open, () => open);
/** Tests only. */
export const resetReflWindowForTests = (): void => set(false);

/** Open the reflectometry workspace: the Stage tab in classic layout, its own window in the window layout
 *  (the layout host's stage-tab adapter turns the request into the window). */
export function showReflWorkspace(): void {
  useApp.getState().setStageTab("reflectometry");
}
