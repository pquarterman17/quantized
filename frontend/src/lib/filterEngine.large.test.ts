// 1,000,000 rows through the paths a plot, a fit and the grid take. The bounds are loose (shared CI machines); the measured numbers are printed.
import { describe, expect, it } from "vitest";

import { visibleWorksheetRows } from "../components/Stage/worksheet/worksheetRows";
import "./filterEngine";
import { analysisData, droppedRows } from "./rowstate";
import type { ColumnFilter, Dataset } from "./types";

const N = 1_000_000;
const time = Array.from({ length: N }, (_, i) => i);
const ds: Dataset = {
  id: "big",
  name: "big",
  data: { time, values: time.map((i) => [(i * 7919) % 1000, i % 5 === 0 ? Number.NaN : i]), labels: ["a", "b"], units: ["", ""], metadata: {} },
};
const time1 = <T,>(f: () => T): [T, number] => {
  const t = performance.now();
  const r = f();
  return [r, performance.now() - t];
};

describe("1,000,000 rows", () => {
  const filter: ColumnFilter[] = [{ col: 0, kind: "cond", op: "gt", a: 250 }, { col: 1, kind: "cond", op: "full" }, { col: 0, kind: "range", max: 800, g: 1 }];
  it("the saved filter: dropped rows and the analysis view of plots, fits and statistics", () => {
    const withFilter = { ...ds, filter: filter.slice(0, 2) };
    const [dropped, tDrop] = time1(() => droppedRows(withFilter));
    const [view, tView] = time1(() => analysisData(withFilter));
    console.log(`1M rows, saved filter (2 conditions): droppedRows ${tDrop.toFixed(0)} ms (${dropped.size} dropped), analysisData ${tView.toFixed(0)} ms (${view?.time.length} kept)`);
    expect(tDrop).toBeLessThan(1000);
    expect(tView).toBeLessThan(2000);
    const grouped = { ...ds, filter };
    const [, tOr] = time1(() => droppedRows(grouped));
    console.log(`1M rows, saved filter with an OR group: droppedRows ${tOr.toFixed(0)} ms`);
    expect(tOr).toBeLessThan(1000);
  });
  it("the bar's view-only conditions: the rows the grid keeps", () => {
    const [rows, t] = time1(() => visibleWorksheetRows(ds.data, undefined, filter.slice(0, 2)));
    console.log(`1M rows, view-only conditions: visibleWorksheetRows ${t.toFixed(0)} ms (${rows.length} shown)`);
    expect(t).toBeLessThan(1000);
    const [, t0] = time1(() => visibleWorksheetRows(ds.data, undefined, []));
    console.log(`1M rows, no condition: visibleWorksheetRows ${t0.toFixed(0)} ms`);
  });
});
