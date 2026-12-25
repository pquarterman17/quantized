// Type-in-place editing of a text object on the plot (plans/OBJECT_EDITOR_CONTRACT.md, "In-place text"). A dependency-free store
// (zustand only, the store/figureDialogs.ts shape) so AppOverlays can gate the ONE lazy editor chunk without importing any of it.
// A double-click on an axis title, the plot title, one legend row, a note or a tick label opens a spec here; the editor
// (components/overlays/InPlaceTextEditor.tsx) draws a text box over the object, and commits through the spec's own `onCommit`.

import { create } from "zustand";

/** A rectangle in client (viewport) pixels. */
export interface InPlaceBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface InPlaceSpec {
  /** Where the text is drawn now: the editor stands exactly over it. */
  box: InPlaceBox;
  /** The text as drawn, and the box's start. */
  text: string;
  /** The box's accessible name ("Y axis title"). */
  label: string;
  /** Shift+Enter inserts a line break where the object holds several lines. */
  multiline?: boolean;
  /** What the drawn text covers now (a title turned on its side is longer than the box that edits it): painted over in the plot's paper
   *  while the box is open, so the original never shows through. Defaults to `box`. */
  cover?: InPlaceBox;
  /** The drawn text's look, so the box reads as the object itself. */
  font?: { family?: string; size?: number; weight?: string | number; italic?: boolean; color?: string };
  /** A title turned on its side is typed horizontally, in a box centred on the title; the rest stand at the text's left edge. */
  align?: "left" | "center";
  /** A point inside the plot window the box belongs to, where the box itself may hang outside it (new text typed at a click near
   *  the window's edge). Defaults to the middle of `box`. */
  within?: { x: number; y: number };
  /** Runs once, with the typed text, only when it differs; the caller makes it ONE undo step. */
  onCommit: (text: string) => void;
  /** The object's full popup: the "More…" button commits the typed text, then calls this. Absent: no button. */
  onMore?: () => void;
  /** Runs last, however the box went away (Enter, Escape, a click elsewhere, More…). */
  onDone?: () => void;
}

interface State {
  spec: InPlaceSpec | null;
}

export const useInPlaceText = create<State>(() => ({ spec: null }));

/** Open the editor over `spec` (another open one is closed first, keeping what was typed: its blur commits). */
export function openInPlaceText(spec: InPlaceSpec): void {
  useInPlaceText.setState({ spec });
}

export function closeInPlaceText(): void {
  useInPlaceText.setState({ spec: null });
}
