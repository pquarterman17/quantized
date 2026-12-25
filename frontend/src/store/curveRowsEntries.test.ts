// A curve's own rows (audit row C61) through the entries that carry a plot: duplicate window, a saved Library figure (and so a page
// panel, a report figure, a batch or copy export, a template replay: they all build their request from the saved document), the
// older figure builder without a document, and Copy format (which does NOT carry rows). The REAL store, serializer and builders.

import { beforeEach, describe, expect, it } from "vitest";

import { buildLegacyFigureSpec, type LegacyFigureState } from "../components/workshops/figurebuilder/legacyFigure";
import { buildFigureSpecFromDocument } from "../lib/figureSpec";
import { captureGraphFormat } from "../lib/graphFormat";
import type { Dataset } from "../lib/types";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { useApp } from "./useApp";

const N = 12;
const ds: Dataset = {
  id: "d1", name: "rows.dat",
  data: {
    time: Array.from({ length: N }, (_v, i) => i),
    values: Array.from({ length: N }, (_v, i) => [100 + i, 200 + i]),
    labels: ["A", "B"], units: ["", ""], metadata: {},
  },
};
const app = () => useApp.getState();
const VIEWPORT = { width: 1600, height: 1000 };
const ROWS = { from: 2, to: 8, every: 3 };
const drawn = (spec: { dataset: { values: number[][] } }, ch: number): number[] => spec.dataset.values.flatMap((r, i) => (Number.isFinite(r[ch]) ? [i] : []));

beforeEach(() => {
  useApp.setState({ datasets: [structuredClone(ds)], activeId: "d1", selectedIds: [], librarySelection: null, plotWindows: [], focusedWindowId: null, editableFigures: [], pages: [], techniqueViewMemory: {}, history: [], future: [], status: "", seriesStyles: {} });
  app().focusWindow(app().createWindow("d1"));
  app().setXKey(null);
  app().setYKeys([0, 1]);
  app().setSeriesStyle(0, { rows: ROWS });
});

describe("entries that carry a graph carry the curve's rows, and draw the same", () => {
  it("a saved Library figure holds them, builds its request with them, and survives save and reopen of the project", () => {
    const docId = app().saveFigure(app().focusedWindowId!)!;
    const doc = app().editableFigures.find((d) => d.id === docId)!;
    expect(doc.plot.view.seriesStyles[0]?.rows).toEqual(ROWS);
    const live = buildFigureSpecFromDocument(doc, app().datasets[0], "fig", { fmt: "svg" });
    expect(drawn(live, 0)).toEqual([2, 5, 8]);
    expect(drawn(live, 1)).toHaveLength(N); // the other curve has none
    const text = serializeWorkspace({ ...app(), plotWindows: app().windowsForSave() });
    expect(JSON.parse(text).version).toBe(11); // an older release refuses the file instead of drawing every row
    app().loadWorkspace(parseWorkspace(text, VIEWPORT));
    const again = buildFigureSpecFromDocument(app().editableFigures.find((d) => d.id === docId)!, app().datasets[0], "fig", { fmt: "svg" });
    expect(drawn(again, 0)).toEqual([2, 5, 8]);
  });

  it("a duplicated window draws the same rows (its view is a copy of this one's)", () => {
    const id = app().duplicateWindow(app().focusedWindowId!)!;
    const win = app().plotWindows.find((w) => w.id === id)!;
    expect((win.view ?? win.document?.plot.view)?.seriesStyles[0]?.rows).toEqual(ROWS);
  });

  it("Copy format does not carry them", () => {
    const view = { ...app(), xFmt: app().xFmt, yFmt: app().yFmt, y2Fmt: app().y2Fmt } as never;
    const format = captureGraphFormat(view, [0, 1]);
    expect(JSON.stringify(format)).not.toContain("rows");
  });
});

describe("the older figure builder (no document open)", () => {
  const state = (): LegacyFigureState => ({
    data: ds.data, xKey: null, yKeys: [0, 1], xScale: "linear", yScale: "linear",
    xFmt: app().xFmt, yFmt: app().yFmt, style: "default", overrides: {}, title: "", xLabel: "", yLabel: "",
    seriesStyles: app().seriesStyles, docSeriesStyles: undefined, docGroupCol: null, y2: null, liveDataset: app().datasets[0],
  });
  it("blanks each limited curve outside its rows, as the document path does", () => {
    const spec = buildLegacyFigureSpec(state())!;
    expect(drawn(spec, 0)).toEqual([2, 5, 8]);
    expect(drawn(spec, 1)).toHaveLength(N);
  });
  it("refuses, with the reason, a rows record the export cannot draw", () => {
    app().setSeriesStyle(0, { rows: { from: 40 } });
    expect(() => buildLegacyFigureSpec({ ...state(), seriesStyles: app().seriesStyles })).toThrow(/beyond the worksheet/);
  });
});

describe('"every n-th" on a line curve joins the kept points in the export (skip_rows)', () => {
  const spec = (id = app().focusedWindowId!) => {
    const docId = app().saveFigure(id)!;
    return buildFigureSpecFromDocument(app().editableFigures.find((d) => d.id === docId)!, app().datasets[0], "fig", { fmt: "svg" });
  };
  it("names the rows the curve skips between its first and last row; the other curve names none", () => {
    const s = spec();
    expect(s.series_styles?.[0]).toMatchObject({ skip_rows: [3, 4, 6, 7] }); // rows 2, 5, 8 are kept (from 3, every 3rd)
    expect(s.series_styles?.[1]).not.toHaveProperty("skip_rows");
  });
  it("positions are in the request's own rows: an excluded row is pruned from the wire, so the later positions move up", () => {
    app().setRowsExcluded("d1", [4]);
    const s = spec();
    expect(s.dataset.time).not.toContain(4);
    expect(s.series_styles?.[0]).toMatchObject({ skip_rows: [3, 5, 6] }); // rows 3, 6, 7 now sit at positions 3, 5, 6
  });
  it("no every-n curve, no skip_rows (a plain row range only blanks the rows outside it)", () => {
    app().setSeriesStyle(0, { rows: { from: 2, to: 8 } });
    expect(spec().series_styles?.[0] ?? {}).not.toHaveProperty("skip_rows");
  });
});
