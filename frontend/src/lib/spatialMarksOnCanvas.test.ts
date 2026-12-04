// "Export page" leaves out the data-pinned notes and shapes of a panel that the screen does not draw (they lie outside the panel's canvas),
// keeps every other mark, and sends a panel with no live cell as it is. The cell is a stand-in with a linear `valToPos` over a 200 x 100 canvas.
import { describe, expect, it } from "vitest";

import type { SpatialPanel } from "./multipanel";
import { noteShown, shapeShown, withoutOffCanvasMarks } from "./spatialMarksOnCanvas";
import type { Annotation, Shape } from "./types";

const cell = (xr: [number, number] = [0, 10], yr: [number, number] = [0, 5]) =>
  ({
    ctx: { canvas: { width: 200, height: 100 }, font: "", measureText: (t: string) => ({ width: t.length * 6 }) },
    bbox: { left: 20, top: 10, width: 170, height: 70 },
    scales: { x: { min: xr[0], max: xr[1] }, y: { min: yr[0], max: yr[1] } },
    // the plot area is the middle of the canvas: x 20..190, y 10..80 (device px, y down)
    valToPos: (v: number, key: string) => (key === "x" ? 20 + ((v - xr[0]) / (xr[1] - xr[0])) * 170 : 80 - ((v - yr[0]) / (yr[1] - yr[0])) * 70),
  }) as never;
const note = (x: number, y: number, extra: Partial<Annotation> = {}): Annotation => ({ id: `n${x}${y}`, x, y, text: "(a)", ...extra }) as Annotation;
const shape = (x1: number, y1: number, x2: number, y2: number, extra: Partial<Shape> = {}): Shape => ({ id: "s", kind: "arrow", x1, y1, x2, y2, ...extra }) as Shape;

describe("which marks the screen draws", () => {
  it("a note inside the plot, one in the margin of the canvas and a page-pinned one are drawn; a note far above or beside the canvas is not", () => {
    expect(noteShown(cell(), note(5, 2))).toBe(true);
    expect(noteShown(cell(), note(5, 5.4))).toBe(true); // a little above the frame: still on the canvas
    expect(noteShown(cell(), note(5, 50))).toBe(false);
    expect(noteShown(cell(), note(-40, 2))).toBe(false);
    expect(noteShown(cell(), note(5, 50, { anchor: "page" }))).toBe(true);
  });

  it("a text box (corner note) above the canvas is not drawn: the case of a panel label after the panel's range changed", () => {
    expect(noteShown(cell(), note(0.2, 7, { corner: true }))).toBe(false);
    expect(noteShown(cell(), note(0.2, 4.5, { corner: true }))).toBe(true);
  });

  it("a shape is drawn when any part of its box meets the canvas", () => {
    expect(shapeShown(cell(), shape(1, 1, 3, 2))).toBe(true);
    expect(shapeShown(cell(), shape(-50, 2, 50, 2))).toBe(true); // runs across
    expect(shapeShown(cell(), shape(1, 20, 3, 30))).toBe(false);
    expect(shapeShown(cell(), shape(1, 20, 3, 30, { anchor: "page" }))).toBe(true);
    expect(shapeShown(cell(), { ...shape(0, 0, 0, 0), kind: "polyline", pts: [[1, 30], [2, 40], [3, 31]] })).toBe(false);
  });
});

describe("the page's panels", () => {
  const panel = (extra: Partial<SpatialPanel>) => ({ datasetId: "d", xKey: null, yKeys: [0], xLim: [0, 10], yLim: [0, 5], xLog: false, yLog: false, row: 0, col: 0, ...extra }) as SpatialPanel;

  it("loses only the marks the cell does not draw; the same array when nothing is lost; a panel without a live cell is untouched", () => {
    const p = panel({ annotations: [note(5, 2), note(5, 60)], shapes: [shape(1, 1, 2, 2), shape(1, 40, 2, 50)] });
    const out = withoutOffCanvasMarks([p, p], (i) => (i === 0 ? cell() : undefined));
    expect(out[0].annotations?.map((a) => a.y)).toEqual([2]);
    expect(out[0].shapes).toHaveLength(1);
    expect(out[1]).toBe(p);
    const zoomedIn = cell([4, 6], [1, 2]); // the user zoomed on screen: the export draws the panel's own range, not this one
    expect(withoutOffCanvasMarks([panel({ annotations: [note(8, 4)], xLim: [0, 10], yLim: [0, 5] })], () => zoomedIn)[0].annotations).toHaveLength(1);
    const fine = panel({ annotations: [note(5, 2)] });
    const same = [fine];
    expect(withoutOffCanvasMarks(same, () => cell())).toBe(same);
  });
});
