// The general analysis tools read a SIMS element of a merged (shared-depth) sheet through its own measured depths, the rule the
// SIMS window measures by (lib/measuredRows.curvePointRows; backend sims_depths.measured_values), never the rows filled between
// them or blank outside its range.
//
// N measured at 0.5,1,2.5,4,6,8,9 and O at 0,1.7,3.1,5.2,7.4,8.6,10: the sheet (io/sims paired_grid) holds every depth, N is
// filled on the straight line between its own points and blank outside them. DOSE is the SIMS window's region dose of N over
// 1-8 nm in atoms/cc x nm, as `region_measures` returns it (tests/test_sims_measured_only.py pins the same number).

import { describe, expect, it } from "vitest";

import { resolveAnalysisInputs, ROW_POLICY } from "./analysisInputs";
import { selectedFitData } from "./fitselection";
import { trapz } from "./integrate";
import { bridgeUnmeasured } from "./measuredRows";
import type { PlotPayload } from "./plotdata";
import { selectRoiRows } from "./quickfit";
import type { Dataset } from "./types";

const NX = [0.5, 1, 2.5, 4, 6, 8, 9];
const NY = [2e17, 1e18, 6e18, 9e18, 4e18, 1e18, 5e17];
const OX = [0, 1.7, 3.1, 5.2, 7.4, 8.6, 10];
const GRID = [0, 0.5, 1, 1.7, 2.5, 3.1, 4, 5.2, 6, 7.4, 8, 8.6, 9, 10];
const lerp = (xs: number[], ys: number[], x: number): number => {
  if (x < xs[0] || x > xs[xs.length - 1]) return NaN; // blank outside its own range
  const k = xs.findIndex((v) => v >= x);
  return xs[k] === x ? ys[k] : ys[k - 1] + ((ys[k] - ys[k - 1]) * (x - xs[k - 1])) / (xs[k] - xs[k - 1]);
};
const OY = [5e20, 4e20, 8e20, 1e20, 2e20, 3e20, 2e20];
const DS: Dataset = {
  id: "sims",
  name: "profile",
  data: {
    time: GRID,
    values: GRID.map((x) => [lerp(NX, NY, x), lerp(OX, OY, x)]),
    labels: ["N", "O"],
    units: ["atoms/cc", "atoms/cc"],
    metadata: { parser_name: "import_sims", x_column_unit: "nm", sims_own_depths: { N: NX, O: OX } },
  },
};
const DOSE = 3.45e19; // region_measures(N, 1..8)["integral"] / 1e-7 (nm -> cm)
const OWN_IN_RANGE = NX.filter((x) => x >= 1 && x <= 8);

describe("general tools on a SIMS element read its measured depths", () => {
  it("Integrate (∫ on the plot) over N, 1-8 nm, equals the SIMS window's region dose", () => {
    const payload = { data: [GRID, DS.data.values.map((r) => (Number.isFinite(r[0]) ? r[0] : null)), DS.data.values.map((r) => r[1])], series: [{ label: "N" }, { label: "O" }], xLabel: "Depth", xUnit: "nm" } as unknown as PlotPayload;
    const drawn = bridgeUnmeasured(payload, [0, 1], DS.data).data; // what the canvas holds: N's filled rows are drawn across
    expect(trapz(drawn[0] as number[], drawn[1] as (number | null)[], 1, 8)).toBeCloseTo(DOSE, -6);
  });

  it("the ROI gadgets (Quick fit, Integrate, Stats) take N's own points, and their area is the dose", () => {
    const sel = selectRoiRows(DS, [1, 8], 0, null);
    expect(sel.x).toEqual(OWN_IN_RANGE);
    expect(trapz(sel.x, sel.y, 1, 8)).toBeCloseTo(DOSE, -6);
  });

  it("Curve Fit fits N's measured points only", () => {
    const fit = selectedFitData(DS, null, [0], null);
    expect(fit?.x).toEqual(NX);
    expect(fit?.y).toEqual(NY);
    const ranged = selectedFitData(DS, null, [0], null, { rowIds: null, range: { lo: 1, hi: 8, source: "manual" }, rowRange: null });
    expect(trapz(ranged!.x, ranged!.y, 1, 8)).toBeCloseTo(DOSE, -6);
    expect(ranged?.sourceRows).toEqual(OWN_IN_RANGE.map((x) => GRID.indexOf(x)));
  });

  it("the Analysis Center's inputs read the same rows and say so; two elements on different depths are refused", () => {
    const one = resolveAnalysisInputs({ datasets: [DS], activeId: DS.id, xKey: null, yKeys: [0], policy: ROW_POLICY.selection, curveRows: null });
    expect(one.ok && one.data.time).toEqual(NX);
    expect(one.ok && one.measuredOnly).toBe(true);
    const both = resolveAnalysisInputs({ datasets: [DS], activeId: DS.id, xKey: null, yKeys: [0, 1], policy: ROW_POLICY.analysisView, curveRows: null });
    expect(both.ok).toBe(false);
    expect(!both.ok && both.reason).toMatch(/N and O were measured at different depths/);
  });

  it("a sheet without the record is read row by row, as before", () => {
    const plain: Dataset = { ...DS, data: { ...DS.data, metadata: { parser_name: "import_sims" } } };
    expect(selectedFitData(plain, null, [0], null)?.x).toEqual(GRID);
  });
});
