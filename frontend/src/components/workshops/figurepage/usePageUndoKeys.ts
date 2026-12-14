// Undo and redo from INSIDE the Figure Page window's own fields. The app's Ctrl+Z / Ctrl+Y handler (components/history) steps aside
// in a text box, to leave the browser its own undo of the typed text. In this window a typed value is a step of the page session
// (usePageSession.ts), so there the shortcut takes the step instead, when the step on top of the history is one of this window's;
// otherwise the box keeps its own text undo. A blur ends the run of typing, so two visits to a field are two steps.

import type { FocusEvent, KeyboardEvent } from "react";

import { endPageRun, stepPageHistory } from "../../../store/pageSessionOps";

const NO_TEXT = /^(range|checkbox|radio|button)$/;

/** A control the app's own handler leaves alone: a text box, a select, an editable block. */
function takesOwnUndo(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  if (el.tagName === "INPUT") return !NO_TEXT.test((el as HTMLInputElement).type);
  return el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable;
}

export function pageUndoKeyHandlers() {
  return {
    onKeyDown(e: KeyboardEvent): void {
      const k = e.key.toLowerCase();
      if (!(e.metaKey || e.ctrlKey) || (k !== "z" && k !== "y") || !takesOwnUndo(e.target)) return;
      const redo = e.shiftKey || k === "y";
      if (!stepPageHistory(redo)) return; // the top step is not this window's: the box keeps its own text undo
      e.preventDefault();
      e.stopPropagation();
    },
    onBlur(_e: FocusEvent): void {
      endPageRun();
    },
  };
}
