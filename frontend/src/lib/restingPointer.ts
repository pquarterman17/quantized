// A new uPlot knows nothing about a pointer that is already resting on it: its
// cursor starts off the plot, so a rebuild (a window resize that steps the text
// size, a new payload) cleared the data-cursor readout until the
// mouse moved. The last pointer position is remembered per document, and a
// freshly built plot under it is given that cursor back.

import type uPlot from "uplot";

const last = new WeakMap<Document, { x: number; y: number } | null>();

/** Start remembering the pointer of `doc` (once per document). */
export function watchPointer(doc: Document): void {
  if (last.has(doc)) return;
  last.set(doc, null);
  const at = (e: Event) => last.set(doc, { x: (e as MouseEvent).clientX, y: (e as MouseEvent).clientY });
  const gone = () => last.set(doc, null);
  // Pointer events too: a drag whose pointerdown is default-prevented (a splitter, a window frame) sends no
  // mousemove until it ends.
  for (const type of ["mousemove", "pointermove", "pointerdown", "pointerup"]) doc.addEventListener(type, at, true);
  doc.addEventListener("pointercancel", gone, true);
  for (const type of ["mouseleave", "pointerleave"]) doc.documentElement.addEventListener(type, gone);
}

/** uPlot `ready` hook: the cursor goes back under a pointer that rests on `u`.
 *  Nothing happens when something else (a menu, the legend) covers that point. */
export function restoreRestingCursor(u: uPlot): void {
  const over = u.over;
  const doc = over?.ownerDocument;
  if (!doc) return;
  watchPointer(doc); // a plot in a window of its own starts its window's watch
  const p = last.get(doc);
  if (!p) return;
  // After the other panels of the same figure: they share one readout, and each one's first paint clears it.
  queueMicrotask(() => {
    const hit = doc.elementFromPoint?.(p.x, p.y);
    if (!hit || !over.contains(hit)) return; // covered, or destroyed meanwhile
    const r = over.getBoundingClientRect();
    u.setCursor({ left: p.x - r.left, top: p.y - r.top });
  });
}
