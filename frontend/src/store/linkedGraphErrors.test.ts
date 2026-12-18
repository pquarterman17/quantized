// A live graph carries the proven symmetric Y error of each source curve, bound by the source curve's identity:
// it follows its curve through Layer Contents add / remove / reorder / re-bind, is re-derived when the graph is
// saved and reopened, and is never guessed (an unproven pairing draws no bars).

import { beforeEach, describe, expect, it } from "vitest";

import { layerRowsOf, newCurve, type LayerRow } from "../lib/layerContents";
import { plotSelectedTogether } from "../lib/plotSelectedTogether";
import type { Dataset } from "../lib/types";
import { parseWorkspace } from "../lib/workspace";
import { serializeWorkspace } from "../lib/workspaceSerialize";
import { applyLayerContents } from "./layerContentsApply";
import { flushLinkedCurves } from "./linkedCurvesSync";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";

/** A sheet with a Y column and a committed symmetric error column; the error is `e` (distinct per sheet, to catch a wrong pairing). */
const sheet = (id: string, y: number, e: number, proven = true): Dataset => ({
  id,
  name: `S${id}`,
  data: { time: [0, 1, 2], values: [[y, e], [y + 1, e], [y + 2, e]], labels: ["Y", "dY"], units: ["V", "V"], metadata: {} },
  ...(proven ? { errorRoles: [{ channel: 1, target: 0, axis: "y" as const, side: "both" as const }] } : {}),
});
const a = sheet("a", 10, 0.1);
const b = sheet("b", 20, 0.2);
const c = sheet("c", 30, 0.3);
const bare = { ...sheet("d", 40, 0.4, false), data: { ...sheet("d", 40, 0.4).data, labels: ["Y", "col2"] } } as Dataset;

const graph = () => useApp.getState().datasets.find((d) => d.linkedCurves)!;
/** For every curve, the error its bars read in the live view: through the view's errKeys onto the graph's own columns. */
function barErrors(): (number | null)[] {
  const g = graph();
  const { errKeys } = useApp.getState();
  return g.linkedCurves!.map((_, i) => {
    const col = errKeys[i];
    return col === undefined ? null : (g.data.values.map((r) => r[col]).find((v) => !Number.isNaN(v)) ?? null);
  });
}
const curveIds = () => graph().linkedCurves!.map((k) => k.datasetId);

beforeEach(async () => {
  useApp.setState({ datasets: [a, b, c, bare], selectedIds: [], history: [], future: [], errKeys: {}, hiddenChannels: [], plotWindows: [], yKeys: null });
  useToasts.setState({ toasts: [] });
  await plotSelectedTogether(["a", "b", "c"]);
  flushLinkedCurves();
});

describe("a live graph carries its curves' error bars", () => {
  it("lands an error column per curve after the curves, bound and shown", () => {
    const g = graph();
    expect(g.data.labels).toEqual(["a", "b", "c", "a error", "b error", "c error"].map((l) => (l.endsWith("error") ? `S${l.split(" ")[0]} error` : `S${l}`)));
    expect(g.errorRoles).toEqual([3, 4, 5].map((ch, i) => ({ channel: ch, target: i, axis: "y", side: "both" })));
    expect(barErrors()).toEqual([0.1, 0.2, 0.3]);
    expect(useApp.getState().hiddenChannels).toEqual([3, 4, 5]); // the error columns are not curves
    expect(useToasts.getState().toasts.at(-1)!.msg).toContain("error bars carried for 3 curves");
  });

  it("follows its curve when one is removed or the order changes", () => {
    const rows = layerRowsOf(graph().linkedCurves!);
    expect(applyLayerContents(graph().id, [rows[2], rows[0]])).toBe(true); // c, a  (b removed)
    expect(curveIds()).toEqual(["c", "a"]);
    expect(graph().data.labels).toHaveLength(4);
    expect(barErrors()).toEqual([0.3, 0.1]);
    expect(applyLayerContents(graph().id, layerRowsOf(graph().linkedCurves!).reverse())).toBe(true);
    expect(curveIds()).toEqual(["a", "c"]);
    expect(barErrors()).toEqual([0.1, 0.3]);
  });

  it("gives an added curve its own error, and none to a source with no proven pairing", () => {
    const rows: LayerRow[] = [...layerRowsOf(graph().linkedCurves!), { curve: newCurve(bare, null, 0), from: null }];
    expect(applyLayerContents(graph().id, rows)).toBe(true);
    expect(barErrors()).toEqual([0.1, 0.2, 0.3, null]); // `bare`'s col2 is not a proven error: fail closed
    const rows2: LayerRow[] = [{ curve: newCurve(b, null, 0), from: null }, ...layerRowsOf(graph().linkedCurves!)];
    expect(applyLayerContents(graph().id, rows2)).toBe(true);
    expect(barErrors()).toEqual([0.2, 0.1, 0.2, 0.3, null]);
  });

  it("re-binding a curve to a source without errors leaves no stale bar; removing every errored curve drops the block", () => {
    const rows = layerRowsOf(graph().linkedCurves!);
    rows[1] = { ...rows[1], curve: newCurve(bare, null, 0) };
    expect(applyLayerContents(graph().id, rows)).toBe(true);
    expect(barErrors()).toEqual([0.1, null, 0.3]);
    const only: LayerRow[] = [{ curve: newCurve(bare, null, 0), from: null }];
    expect(applyLayerContents(graph().id, only)).toBe(true);
    expect(graph().data.labels).toHaveLength(1);
    expect(graph().errorRoles ?? []).toEqual([]);
    expect(useApp.getState().errKeys).toEqual({});
  });

  it("is re-derived from the sources when the graph is saved and reopened", () => {
    const rows = layerRowsOf(graph().linkedCurves!);
    applyLayerContents(graph().id, [rows[2], rows[0]]);
    const st = useApp.getState();
    const w = parseWorkspace(serializeWorkspace({ ...st, plotWindows: st.windowsForSave() }), { width: 1600, height: 900 });
    const reopened = w.datasets.find((d) => d.linkedCurves)!;
    // Reopened with a stale cache (no error block): the next build re-derives it from the sources.
    const stale: Dataset = { ...reopened, errorRoles: undefined, data: { ...reopened.data, labels: reopened.data.labels.slice(0, 2), units: reopened.data.units.slice(0, 2), values: reopened.data.values.map((r) => r.slice(0, 2)) } };
    useApp.setState({ datasets: w.datasets.map((d) => (d.id === stale.id ? stale : d)), activeId: stale.id, errKeys: {}, hiddenChannels: [] });
    flushLinkedCurves();
    useApp.setState((s) => ({ datasets: [...s.datasets] })); // nudge the watcher
    flushLinkedCurves();
    const g = graph();
    expect(g.errorRoles).toEqual([2, 3].map((ch, i) => ({ channel: ch, target: i, axis: "y", side: "both" })));
    expect(g.data.labels).toHaveLength(4);
  });
});
