// Runs the command a chord names (lib/chords), with the same availability check
// and busy tracking as the menu and palette. Lazy.

import { buildAppActions } from "../appCommands";
import { runAction, useCommands } from "./commands";
import { useApp } from "./useApp";

export function runChord(id: string): void {
  const action = [...buildAppActions(useApp.getState), ...useCommands.getState().menuCommands].find((a) => a.id === id);
  if (!action) return;
  const off = typeof action.disabled === "function" ? action.disabled() : action.disabled;
  if (off) {
    const why = typeof action.disabledReason === "function" ? action.disabledReason() : action.disabledReason;
    useApp.getState().setStatus(`${action.label.replace(/…$/, "")} unavailable${why ? `: ${why}` : ""}`);
    return;
  }
  runAction(action);
}
