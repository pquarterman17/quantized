// The Ctrl/Cmd chords (and F1) that run a command, in one table: the key handler
// (useGlobalShortcuts) binds from it and the shortcut sheet (lib/shortcuts) is
// generated from it. Eager, so it only decides whether a key is claimed; the
// command itself runs from the lazy store/chordRun.
//
// A key is left alone while the user types (a text box, cell editor or dialog
// field keeps its native meaning), and when a closer surface already took it
// (the worksheet grid's Ctrl+F / Ctrl+D / Ctrl+A, the Library tree's Ctrl+A).

import { hasDesktopShell } from "./desktopBridge";
import { isEditingTarget } from "./editingTarget";

/** Key ("+" = with Shift) -> command id. */
export const CHORDS: Readonly<Record<string, string>> = {
  F1: "help",
  o: "open-workspace",
  i: "import",
  n: "new-project",
  e: "export-figure",
  "+e": "export-worksheet",
  d: "duplicate",
  a: "select-all-datasets",
  f: "find-in-project",
  "+f": "find-in-project",
  "+c": "copy-as",
};

/** The command this key runs now, or null. Calls preventDefault when the app claims the key. */
export function claimChord(e: KeyboardEvent): string | null {
  const mod = (e.ctrlKey || e.metaKey) && !e.altKey;
  const id = CHORDS[e.key === "F1" ? "F1" : mod ? (e.shiftKey ? "+" : "") + e.key.toLowerCase() : ""];
  if (!id || e.defaultPrevented) return null;
  const t = e.target as HTMLElement;
  if (isEditingTarget(t)) {
    if (id === "open-workspace" || id === "help") e.preventDefault(); // never the browser's own Open File or help tab
    return null;
  }
  // A browser keeps Ctrl+N for itself; only the installed app has it.
  if (id === "new-project" && !hasDesktopShell()) return null;
  // Select all belongs to the focused surface: the Library, or nothing in particular.
  if (id === "select-all-datasets" && t !== t.ownerDocument?.body && !t.closest?.(".qzk-library")) return null;
  e.preventDefault(); // held keys too: no browser bookmark / search box / inspector on auto-repeat
  // A grid or a tool window keeps its own selection; do not act behind it.
  const keeps = id === "copy-as" ? "[role=grid]" : id === "duplicate" && "[data-tool-window]";
  if (e.repeat || (keeps && t.closest?.(keeps))) return null;
  return id;
}
