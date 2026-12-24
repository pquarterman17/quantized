// Reflectometry workspace: one gesture on a value's slider, and the keyboard's steps. Not React. The same rules as a drag on a plot
// (reflWsDragSession): the first movement opens ONE Undo step and every later one stays inside it; Escape while the pointer is down
// takes that step back (`undo`) and ignores the rest of the gesture; keys close together are one step; while it goes on the live
// curves are asked for at the drag's rate (`active`) and the readout names what the slide reaches. Listeners are on the document the
// slider lives in.

import { listen, ownerDoc } from "../../../lib/ownDocument";
import { setDrag } from "./reflWsDragState";
import { end, grab, record, undo } from "./reflWsUndo";

interface Gesture {
  began: boolean;
  cancelled: boolean;
  finish: (keep: boolean) => void;
}

let gesture: Gesture | null = null;
let keyTimer: ReturnType<typeof setTimeout> | null = null;
const KEY_HOLD_MS = 900;

/** The pointer went down on a slider: a gesture, until it is released (kept) or Escape is pressed (taken back). */
export function slideDown(el: Element): void {
  gesture?.finish(true);
  const doc = ownerDoc(el);
  const offs: (() => void)[] = [];
  const g: Gesture = {
    began: false,
    cancelled: false,
    finish: (keep) => {
      if (gesture !== g) return;
      gesture = null;
      offs.forEach((f) => f());
      if (g.began && !keep) {
        g.cancelled = true;
        undo();
      } else end();
      setDrag({ active: false, readout: null });
    },
  };
  gesture = g;
  offs.push(
    listen(doc, "pointerup", () => g.finish(true)),
    listen(doc, "pointermove", (ev: PointerEvent) => {
      if (ev.buttons === 0) g.finish(true); // the release was lost
    }),
    listen(doc, "pointercancel", () => g.finish(false)),
    listen(doc, "pointerdown", () => g.finish(true), true),
    ...(doc.defaultView ? [listen(doc.defaultView, "pagehide", () => g.finish(true))] : []),
    listen(
      doc,
      "keydown",
      (ev: KeyboardEvent) => {
        if (ev.key !== "Escape") return;
        ev.preventDefault();
        ev.stopPropagation();
        g.finish(false);
        // The rest of this pointer gesture writes nothing: a cancelled slide stays cancelled until the pointer is up.
        cancelled = g;
        offs.push(listen(doc, "pointerup", () => (cancelled = null)));
      },
      true,
    ),
  );
}

let cancelled: Gesture | null = null;

/** A value of the slider: `write` puts it in the model (what typing the number does). `label` names the Undo step, `text` the readout. */
export function slide(label: string, write: () => void, text: string): void {
  if (cancelled) return;
  if (gesture) {
    if (!gesture.began) {
      end();
      gesture.began = true;
    }
    grab(label);
    setDrag({ active: true, readout: { kind: "value", text } });
    write();
    return;
  }
  // Keys: steps close together are one step, and the curves follow at the drag's rate for as long as they come.
  record(label);
  setDrag({ active: true, readout: { kind: "value", text } });
  write();
  if (keyTimer) clearTimeout(keyTimer);
  keyTimer = setTimeout(() => {
    keyTimer = null;
    setDrag({ active: false, readout: null });
  }, KEY_HOLD_MS);
}

/** Tests only. */
export function resetSlideForTests(): void {
  gesture = null;
  cancelled = null;
  if (keyTimer) clearTimeout(keyTimer);
  keyTimer = null;
}
