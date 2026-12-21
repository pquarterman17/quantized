// A workspace saved before SIMS elements with few measured points opened with markers (#1932) reopens with them, through the
// one place saved views are read (parseWorkspace), and keeps every styling choice the user made.

import { describe, expect, it } from "vitest";

import { createFigureDocument } from "./figureDocument";
import { defaultPlotView, type PlotView } from "./plotview";
import { migrateSimsWindows, withSparseMarkers } from "./simsViewMigrate";
import type { Dataset, SeriesStyle } from "./types";
import { parseWorkspace, serializeWorkspace } from "./workspace";

// B measured at 0,1,2,3 and O at 0.5,1.5,2.5,3.5 (a paired export merged onto one depth column); Si has no record.
const time = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
const SIMS: Dataset = {
  id: "d1",
  name: "profile",
  data: {
    time,
    values: time.map((t) => [1e18 + t, 5e20 + t, 1e22]),
    labels: ["B", "O", "Si"],
    units: ["atoms/cc", "atoms/cc", "atoms/cc"],
    metadata: { parser_name: "import_sims", sims_own_depths: { B: [0, 1, 2, 3], O: [0.5, 1.5, 2.5, 3.5] } },
  },
};

// The styles as the old code saved them: B styled by the user but never given a marker choice, O switched to a line.
const OLD: Record<number, SeriesStyle> = { 0: { color: "#3366cc", width: 2 }, 1: { marker: false, color: "#aa0000" } };

function oldWindowText(ds: Dataset = SIMS, styles: Record<number, SeriesStyle> = OLD): string {
  const view: PlotView = { ...defaultPlotView(), yKeys: [0, 1, 2], seriesStyles: styles };
  const document = createFigureDocument({ id: "w1", name: "W", datasetId: ds.id, view });
  const win = { id: "w1", kind: "plot", title: "W", datasetId: ds.id, geometry: { x: 0, y: 0, w: 1, h: 1 }, z: 1, winState: "normal", view, document, bg: "theme", linkGroup: null, pinned: false } as const;
  const editable = createFigureDocument({ id: "f1", name: "F", datasetId: ds.id, view });
  return serializeWorkspace({ datasets: [ds], plotWindows: [win as never], editableFigures: [editable] });
}

describe("saved SIMS views from before per-element markers", () => {
  it("reopen with markers on the sparse elements, the user's colour, width and line choice kept", () => {
    const back = parseWorkspace(oldWindowText(), { width: 800, height: 600 });
    const w = back.plotWindows[0];
    const want = { 0: { color: "#3366cc", width: 2, marker: true }, 1: { marker: false, color: "#aa0000" } };
    expect(w.view.seriesStyles).toEqual(want);
    expect(w.kind === "plot" && w.document?.plot.view.seriesStyles).toEqual(want); // the canonical document agrees with the view
    expect(back.editableFigures?.[0].plot.view.seriesStyles).toEqual(want); // a Library figure is read the same way
  });

  it("an element with no style at all gets one with a marker; a column without a record is left alone", () => {
    const back = parseWorkspace(oldWindowText(SIMS, {}), { width: 800, height: 600 });
    expect(back.plotWindows[0].view.seriesStyles).toEqual({ 0: { marker: true }, 1: { marker: true } });
  });

  it("a sheet without the measured-depths record opens exactly as saved", () => {
    const plain: Dataset = { ...SIMS, data: { ...SIMS.data, metadata: { parser_name: "import_sims" } } };
    const back = parseWorkspace(oldWindowText(plain), { width: 800, height: 600 });
    expect(back.plotWindows[0].view.seriesStyles).toEqual(OLD);
  });

  it("is idempotent and returns the same objects when nothing needs it", () => {
    const once = parseWorkspace(oldWindowText(), { width: 800, height: 600 }).plotWindows;
    expect(migrateSimsWindows(once, [SIMS])[0]).toBe(once[0]);
    const done = { 0: { marker: true }, 1: { marker: false } };
    expect(withSparseMarkers(done, SIMS.data)).toBe(done);
  });
});
