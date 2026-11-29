// A saved editable figure that holds a spatial panel's window following a named range is re-read by the named-range sync, as
// the live view's and another window's are (ROW_RANGE_CONTRACT 3.6 + 5.2, #1298). A FROZEN document holds its data snapshot,
// and its cached rows index THAT snapshot, so it never follows. Through the real store: a retarget, a row insert and a deleted
// range; the rows a link covers are compared with numpy's slice (`np.arange(50)[10:20]`, `[20:30]`).
import { beforeEach, describe, expect, it } from "vitest";

import { spatialComposition } from "../lib/composition";
import { createFigureDocument, type FigureDocument } from "../lib/figureDocument";
import { panelRangeKey } from "../lib/panelRowRanges";
import { defaultPlotView } from "../lib/plotview";
import type { Dataset } from "../lib/types";
import { defineNamedRange, removeNamedRange, retargetNamedRange } from "./namedRanges";
import { linkPanelRowRange } from "./panelRowRangeSet";
import { hasRangeLinks, installRangeLinkSync, resetRangeLinkSyncForTests } from "./rangeLinkSync";
import { useApp } from "./useApp";

const n = 50;
const sheet = (id: string): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: Array.from({ length: n }, (_v, i) => i), values: Array.from({ length: n }, (_v, i) => [i * 3]), labels: ["v"], units: [""], metadata: {} },
});
const panel = { datasetId: "e", xKey: null, yKeys: [0], xLim: [0, 1] as [number, number], yLim: [0, 1] as [number, number], xLog: false, yLog: false, row: 0, col: 0, sourceFigureIds: ["G/1"] };
const ke = panelRangeKey(panel, 0);
const st = () => useApp.getState();
let id = "";

/** A saved figure whose view holds a panel window following the named range `id`, as a live or a frozen document. */
function figure(name: string, mode: "live" | "frozen"): FigureDocument {
  const view = { ...defaultPlotView(), panelRowRanges: { [ke]: { from: 10, to: 19, named: id, namedAs: "Base" } } };
  const doc = createFigureDocument({ id: `fig-${name}`, name, datasetId: "e", view });
  return mode === "live" ? doc : { ...doc, data: { ...doc.data, mode: "frozen" } as FigureDocument["data"] };
}
const held = (i: number) => st().editableFigures[i]!.plot.view.panelRowRanges?.[ke];

beforeEach(() => {
  resetRangeLinkSyncForTests();
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({ datasets: [sheet("d"), sheet("e")], activeId: "d", history: [], future: [], status: "", composition: spatialComposition([panel]) });
  const made = defineNamedRange({ name: "Base", scope: "sheet", datasetId: "e", cols: [0], rows: { from: 10, to: 19 } });
  id = made.ok ? made.id : "";
  useApp.setState({ editableFigures: [figure("Live", "live"), figure("Frozen", "frozen")] });
});

describe("a saved figure's panel window that follows a named range", () => {
  it("is a live link the sync knows about, and a frozen one is not", () => {
    expect(hasRangeLinks()).toBe(true);
    useApp.setState({ editableFigures: [figure("Frozen", "frozen")] });
    expect(hasRangeLinks()).toBe(false);
  });

  it("follows a retarget and a row insert (rows compared with numpy's slice), and a frozen figure keeps its snapshot", () => {
    installRangeLinkSync();
    expect(retargetNamedRange(id, { datasetId: "e", cols: [0], rows: { from: 20, to: 29 } })).toMatchObject({ ok: true });
    expect(held(0)).toMatchObject({ from: 20, to: 29, named: id });
    const sheetE = st().datasets.find((d) => d.id === "e")!;
    const rows = Array.from({ length: n }, (_v, i) => i * 3).slice(held(0)!.from, held(0)!.to + 1); // numpy: np.arange(50)[20:30] * 3
    expect(rows).toEqual(sheetE.data.values.slice(20, 30).map((r) => r[0]));
    st().insertRows("e", 0, 2);
    expect(held(0)).toMatchObject({ from: 22, to: 31, named: id }); // moved once, not twice
    expect(held(1)).toEqual({ from: 10, to: 19, named: id, namedAs: "Base" }); // frozen: its rows index its own snapshot
  });

  it("is refused with the reason when the range is deleted (never every row), and Undo brings the link back", () => {
    installRangeLinkSync();
    expect(removeNamedRange(id, { confirmed: true })).toMatchObject({ removed: true });
    expect(held(0)).toMatchObject({ from: 0, to: -1, named: id, refused: "the named range was removed" });
    expect(held(1)).toEqual({ from: 10, to: 19, named: id, namedAs: "Base" });
    st().undo();
    expect(held(0)).toEqual({ from: 10, to: 19, named: id, namedAs: "Base" });
  });

  it("keeps up alongside the live view's own link (the popup's setter starts the sync)", () => {
    expect(linkPanelRowRange(ke, id)).toEqual({ ok: true }); // the live view's own link starts the sync
    retargetNamedRange(id, { datasetId: "e", cols: [0], rows: { from: 5, to: 7 } });
    expect(held(0)).toMatchObject({ from: 5, to: 7, named: id });
    expect(st().panelRowRanges?.[ke]).toMatchObject({ from: 5, to: 7, named: id });
  });
});
