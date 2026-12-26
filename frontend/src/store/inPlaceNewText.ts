// New text on a plot is typed where it will stand (GUI redesign 5.3, owner
// decision 5): the type-in-place box opens at the click, empty. Enter or a
// click elsewhere keeps what was typed, Escape or an empty box adds nothing.
// Same answer as `askAnnotationText`, the dialog it replaces, which stays for a
// caller with no place on the screen to type at.

import { focusedDoc } from "../lib/focusedDoc";
import { openInPlaceText } from "./inPlaceText";

/** A point in client pixels of the window in use. */
export interface TypeAt { x: number; y: number }

export interface NewText {
  /** Null when cancelled or left empty. */
  text: string | null;
  /** "More…" was pressed: the caller opens the new object's full settings. */
  more: boolean;
}

/** A plain label's font size on the plot, px. */
const LABEL_PX = 12;

export function typeNewText(at: TypeAt, label: string, opts: { size?: number; more?: boolean; multiline?: boolean } = {}): Promise<NewText> {
  const size = opts.size ?? LABEL_PX;
  const height = Math.round(size * 1.5);
  return new Promise((resolve) => {
    let text: string | null = null;
    let more = false;
    openInPlaceText({
      // A note is drawn right of its point, standing on it.
      box: { left: at.x + 6, top: at.y - height, width: 180, height },
      cover: { left: at.x, top: at.y, width: -4, height: -4 }, // nothing is drawn there yet: paint over nothing
      within: at, // the box stands right of the click, which may be at the window's edge
      text: "",
      label,
      multiline: opts.multiline,
      font: { size, family: getComputedStyle(focusedDoc().documentElement).getPropertyValue("--font-ui") || undefined },
      onCommit: (typed) => void (text = typed.trim() || null),
      onMore: opts.more ? () => void (more = true) : undefined,
      onDone: () => resolve({ text, more }),
    });
  });
}
