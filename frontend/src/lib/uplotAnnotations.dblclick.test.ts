import { beforeEach, describe, expect, it, vi } from "vitest";
import type uPlot from "uplot";

import { annotationPlugin, resetNoteClick } from "./uplotAnnotations";

// A double-click's second press also lands on the plot (the in-place editor is not mounted yet). Its release must not seed
// a "click", or a drag started within the double-click window afterwards is read as a second double-click and lost
// (the annotation-shape-lifecycle e2e flake, 2026-12-21).
function makeU() {
  const root = document.createElement("div");
  const over = document.createElement("div");
  root.appendChild(over);
  document.body.appendChild(root);
  const conv = (v: number, scale: string) => (scale === "x" ? v : 100 - v);
  const u = {
    root,
    over,
    ctx: { font: "", canvas: { width: 100, height: 100 }, measureText: (t: string) => ({ width: t.length * 6 }) as TextMetrics },
    bbox: { left: 0, top: 0, width: 100, height: 100 },
    scales: { x: {}, y: {} },
    valToPos: conv,
    posToVal: conv,
    redraw: vi.fn(),
    setData: vi.fn(),
  } as unknown as uPlot;
  return { u, over };
}
const mouse = (type: string, x: number, y: number) => new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true });

describe("annotationPlugin — the tail of a double-click", () => {
  beforeEach(resetNoteClick);

  it("a drag pressed right after a double-click moves the note instead of editing it again", () => {
    const { u, over } = makeU();
    const onEditText = vi.fn();
    const onMove = vi.fn();
    const plugin = annotationPlugin([{ id: "a1", x: 50, y: 30, text: "Tc" }], "#fff", "11px mono", { interactive: true, selectedId: null, onSelect: vi.fn(), onMove, onEditText });
    (plugin.hooks.ready as (u: uPlot) => void)(u);
    const press = () => {
      over.dispatchEvent(mouse("mousedown", 50, 70));
      document.dispatchEvent(mouse("mouseup", 50, 70));
    };
    press(); // a priming click
    press(); // first press of the double-click: opens the editor
    press(); // second press: no editor in the way yet
    expect(onEditText).toHaveBeenCalledTimes(1);
    over.dispatchEvent(mouse("mousedown", 50, 70)); // the drag, within the window
    document.dispatchEvent(mouse("mousemove", 70, 60));
    document.dispatchEvent(mouse("mouseup", 70, 60));
    expect(onEditText).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenCalledTimes(1);
  });
});
