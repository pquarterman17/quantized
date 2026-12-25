// Undo/Redo (MAIN_PLAN #9): the command-registry counterpart to the
// snapshot-history slice (store/history.ts) — published into the shared
// command registry (`store/commands.ts`'s `useCommands`) so the Edit menu
// and the ⌘K palette both pick up "Undo <label>" / "Redo <label>" with ZERO
// lines added to appCommands.ts's pinned curated-actions list. Same "wire
// through the registry, never inline in the pinned list" pattern
// `windows/useWindowCommands` uses for the Window menu — see its header for
// the fuller rationale.
//
// Unlike the Window commands (static labels, published once on mount),
// Undo/Redo's LABELS must track the live stack top, so this hook
// re-publishes whenever the top history/future label changes (a reactive
// selector drives the publish effect, not a one-shot `useEffect(..., [])`).
// Both sources coexist in the registry via `setMenuCommands`'s per-source
// merge (commands.ts) — this hook's "history" key never clobbers
// useWindowCommands' "windows" key or vice versa.
//
// Also owns the actual Ctrl+Z / Ctrl+Shift+Z (Cmd on macOS) key handling —
// same precedent as useWindowCommands owning Ctrl+Tab / ⌘⇧N-D-W: an
// extracted feature that publishes its own commands also owns their key
// handling, rather than growing useGlobalShortcuts.ts's central switch.
// Native text undo in an input/textarea/contentEditable must keep working,
// so every handler here is guarded by the same `isEditing` check
// useGlobalShortcuts/useWindowCommands each carry locally. A key another
// handler has claimed (a tool window with its own undo) is left alone.
//
// WHAT the two keys step through, edits and zooms in one order, and the notice
// that names it, is store/undoRoute.ts (loaded at startup, off the eager bundle).

import { useEffect } from "react";

import { listenForAppShortcuts } from "../../lib/appShortcuts";
import { useCommands, type Action } from "../../store/commands";
import { toast } from "../../store/toasts";
import { redoLast, undoLast, undoRoute, warmUndoRoute } from "../../store/undoRouteLazy";
import { useApp } from "../../store/useApp";

/** Input types with no text of their own to undo, so the app's Ctrl+Z should
 *  win there.
 *
 *  Group S review finding 5: this guard used to treat ANY `<input>` as
 *  text-editing, which swallowed Ctrl+Z for controls that have nothing to
 *  undo. A native `<input type="range">` keeps focus after a click-drag, so the
 *  Data Filter's slider left the user pressing Ctrl+Z at a focused thumb and
 *  getting nothing — the filter had only just become undoable and the obvious
 *  way to reach it did not work.
 *
 *  Stated as the SHORT list rather than enumerating the text-like types,
 *  because that makes the default the safe one: an input type nobody has
 *  thought about yet keeps the browser's own field-level undo, which is the
 *  right answer for anything text-shaped. Hijacking a real text field's Ctrl+Z
 *  to roll back a dataset edit would be worse than the gap this closes. */
const NO_TEXT_TO_UNDO = /^(range|checkbox|radio)$/;

function isEditing(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "INPUT") return !NO_TEXT_TO_UNDO.test((el as HTMLInputElement).type);
  return tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

/** The Edit-group history commands for the current stack-top labels. Exported
 *  so the palette-ranking tests rank the REAL entries, not a copy. */
export function buildHistoryActions(undoLabel: string | null, redoLabel: string | null): Action[] {
  return [
    {
      id: "history-undo",
      group: "Edit",
      label: undoLabel ? `Undo ${undoLabel}` : "Undo",
      shortcut: "⌘Z",
      disabled: !undoLabel,
      disabledReason: "Nothing to undo yet",
      run: undoLast,
    },
    {
      id: "history-redo",
      group: "Edit",
      label: redoLabel ? `Redo ${redoLabel}` : "Redo",
      shortcut: "⌘⇧Z",
      disabled: !redoLabel,
      disabledReason: "Nothing to redo yet",
      run: redoLast,
    },
    {
      // The Edit menu lists this as its "Undo history" flyout (appMenuModel), so
      // the menu skips this entry; the palette opens the same list as a picker.
      id: "history-list",
      group: "Edit",
      label: "Undo history…",
      opensDialog: true,
      paletteOnly: true,
      run: () =>
        void import("../../lib/undoHistory").then((m) => m.openUndoHistory(useApp.getState), () =>
          toast("could not load undo history"),
        ),
    },
  ];
}

/** Keystrokes already acted on. Two mounts can listen at once (the idle Action bar beside a crashed workspace's
 *  recovery screen): one press is one step. */
const handled = new WeakSet<Event>();

/** Publishes the two entries and listens for their keys. It holds no React state: the hosts that call it draw every plot
 *  window, and the names change with each zoom, so a render here would rebuild linked plots under the zoom just made. */
export function useHistoryCommands(): void {
  useEffect(() => {
    let last: string | undefined;
    const publish = (): void => {
      const s = useApp.getState();
      const names = [undoRoute.label?.(s) ?? null, undoRoute.label?.(s, true) ?? null] as const;
      const key = JSON.stringify(names);
      if (key === last) return;
      last = key;
      useCommands.getState().setMenuCommands("history", buildHistoryActions(...names));
    };
    publish();
    void warmUndoRoute();
    return useApp.subscribe(publish);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      // Ctrl+Y is redo too (the Windows/Origin convention; soak test).
      if (!(e.metaKey || e.ctrlKey) || (key !== "z" && key !== "y") || e.defaultPrevented || isEditing(e.target)) return;
      e.preventDefault();
      if (handled.has(e)) return;
      handled.add(e);
      if (e.shiftKey || key === "y") redoLast();
      else undoLast();
    };
    // R15: never while a modal dialog is open (lib/appShortcuts.ts).
    return listenForAppShortcuts(onKey);
  }, []);
}
