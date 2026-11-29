// A page's text labels hung on one layer but placed over another (`originStrayMarks.ts`). The layers are the decoded
// RockingCurve.opju "Graph3" page (three tiled panels; every label is recorded on layer 1, in layer 1's own data coordinates).

import { describe, expect, it } from "vitest";

import { resolveFigurePanels } from "./originSpatialPanels";
import type { OriginFigureEntry } from "./originFigures";
import { strayMarkMoves } from "./originStrayMarks";
import type { Dataset, OriginFigure } from "./types";

const layer = (o: Partial<OriginFigure>): OriginFigure => ({
  name: "Graph3", x_from: 0, x_to: 1, x_log: false, y_from: 0.4, y_to: 60000, y_log: true, n_curves: 1, annotations: [], ...o,
});
const FRAMES = [
  { left: 284, top: 26, right: 2201, bottom: 1436 },
  { left: 2338, top: 26, right: 4255, bottom: 1436 },
  { left: 4392, top: 26, right: 6309, bottom: 1436 },
];
const PAGE = [
  layer({
    frame: FRAMES[0],
    annotation_marks: [
      { text: "Nb", x: 0.8828089375284998, y: 46277.8106430428 },
      { text: "(a)", x: 0.011476264997391758, y: 49399.045343328275 },
      { text: "(b)", x: 1.0892018779342723, y: 48983.246902553146 },
      { text: "(c)", x: 2.1585811163275954, y: 45012.97344440404 },
    ],
  }),
  layer({ frame: FRAMES[1], x_to: 1.4, y_to: 40000, annotation_marks: [{ text: "Nb/Al", x: 1.1325125398996807, y: 33438.32271199302 }] }),
  layer({ frame: FRAMES[2], x_from: 0.2, x_to: 2.0, y_to: 450000, y_from: 1, annotation_marks: [{ text: "Nb/Au", x: 1.5830369357045142, y: 300088.5850000437 }] }),
];

describe("a page label hung on the wrong layer", () => {
  const { kept, moved } = strayMarkMoves(PAGE);

  it("keeps the marks inside their own frame and moves the two that sit over the neighbours", () => {
    expect(kept[0].map((m) => m.text)).toEqual(["Nb", "(a)"]);
    expect(moved.map((m) => [m.mark.text, m.from, m.to])).toEqual([["(b)", 0, 1], ["(c)", 0, 2]]);
  });

  it("puts a moved label at the same PAGE point, by an independent computation", () => {
    // "(b)": page x = 284 + 1.0892018779342723 * 1917 = 2371.9; layer 2 frame starts at 2338 -> (2371.9 - 2338) / 1917 of its x span.
    const b = moved[0].mark;
    expect(b.x).toBeCloseTo(((284 + 1.0892018779342723 * 1917 - 2338) / 1917) * 1.4, 9);
    // y: the same fraction of the (log) y span on both layers -> same page height.
    const fy = Math.log10(48983.246902553146 / 0.4) / Math.log10(60000 / 0.4);
    expect(Math.log10(b.y / 0.4) / Math.log10(40000 / 0.4)).toBeCloseTo(fy, 9);
    const c = moved[1].mark;
    expect(c.x).toBeCloseTo(0.2 + ((284 + 2.1585811163275954 * 1917 - 4392) / 1917) * 1.8, 9);
  });

  it("leaves a mark no sibling holds where it was, and a layer with no frame alone", () => {
    const off = [layer({ frame: FRAMES[0], annotation_marks: [{ text: "far", x: 40, y: 10 }] }), PAGE[1]];
    expect(strayMarkMoves(off).moved).toEqual([]);
    const bare = [layer({ annotation_marks: PAGE[0].annotation_marks }), PAGE[1]];
    expect(strayMarkMoves(bare).moved).toEqual([]);
    expect(strayMarkMoves(bare).kept[0]).toHaveLength(4);
  });
});

describe("the panels a spatial page resolves", () => {
  const ds = (id: string): Dataset => ({
    id, name: "M:Book1", data: { time: [0], values: [[1]], labels: ["A"], units: [""], metadata: { origin_book: "Book1", x_column_name: "A", origin_column_names: ["B"] } },
  });
  const entries: OriginFigureEntry[] = PAGE.map((f, i) => ({
    id: `f${i + 1}`, stem: "M", datasetId: "d1", siblingIds: ["d1"],
    figure: { ...f, layer: i + 1, curves: [{ book: "Book1", x: "A", y: "B" }] },
  }));

  it("no two labels of the page end up at one canvas point", () => {
    const panels = resolveFigurePanels(entries, [ds("d1")]);
    expect(panels).not.toBeNull();
    const [p1, p2, p3] = panels ?? [];
    expect(p1.annotations?.map((a) => a.text)).toEqual(["Nb", "(a)"]);
    expect(p2.annotations?.map((a) => a.text)).toEqual(["Nb/Al", "(b)"]);
    expect(p3.annotations?.map((a) => a.text)).toEqual(["Nb/Au", "(c)"]);
    const ids = (panels ?? []).flatMap((p) => p.annotations ?? []).map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Within a panel, as fractions of its own axes, no two labels share a spot.
    for (const [i, p] of (panels ?? []).entries()) {
      const f = PAGE[i];
      const pts = (p.annotations ?? []).map((a) => [(a.x - f.x_from) / (f.x_to - f.x_from), Math.log10(a.y / f.y_from) / Math.log10(f.y_to / f.y_from)]);
      for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) expect(Math.abs(pts[a][0] - pts[b][0])).toBeGreaterThan(0.05);
    }
  });
});
