// Every spreadsheet-bound path keeps an imported name as TEXT: no TAB or CSV
// cell starts a formula, and the app's own paste gets the original text back.
import { describe, expect, it } from "vitest";

import { forceCurveCsv, forceTableCsv } from "../components/workshops/forcecurve/forceTable";
import { pairsCsv } from "../components/workshops/forcecurve/forcePairRun";
import { rowsToText } from "../components/workshops/sans/sansTable";
import { surfaceResultText } from "../components/workshops/surfacefit/surfaceFitText";
import type { ForceResult } from "./api/forceCurve";
import type { SurfaceFitResult } from "./api/analysisExtras";
import { gridToClipboardText, parseClipboardGrid } from "./clipboardGrid";
import { payloadToTSV, tableToTSV } from "./clipboardExtras";
import { tableToHtml, tableToPlain } from "./clipboardTable";
import { tsvCell, unguardCell } from "./csvCell";
import { metadataToTSV } from "./metadata";
import { correlationToTSV } from "./multivar";
import type { PlotPayload } from "./plotdata";

const F = "=1+1";
/** No cell of `text` (split on `sep`, quotes unwrapped) starts a formula. */
function inert(text: string, sep: "\t" | "," = "\t"): void {
  for (const line of text.split(/\r?\n/)) {
    for (const cell of line.split(sep)) expect(cell.replace(/^"+/, "")).not.toMatch(/^[=+@]/);
  }
  expect(text).toContain("'=1+1");
}

describe("clipboard tables", () => {
  it("guards strings and leaves numbers alone", () => {
    inert(tableToTSV([F, "y"], [[F, -1.5]]));
    inert(gridToClipboardText([[F, -2, "a\t=1+1"]]));
    inert(tableToPlain([F], [[F], ["x\n=1+1"]]));
    inert(payloadToTSV({ xLabel: F, xUnit: "", series: [{ label: F, unit: "" }], data: [[1], [-2]] } as unknown as PlotPayload));
    inert(metadataToTSV({ [F]: F }));
    inert(correlationToTSV([F], [[1]]));
    expect(tableToTSV(["a"], [[-1.5], ["-1.5"]])).toBe("a\n-1.5\n-1.5");
    expect(tableToHtml(null, [[F]])).toContain(">&#39;=1+1<".replace("&#39;", "'"));
  });

  it("leaves an apostrophe the guard would not have added", () => {
    for (const s of ["'quoted'", "'-1.5", "'-3 + 4i", "'", "''", "it's"]) expect(unguardCell(s)).toBe(s);
  });

  it("round-trips through the app's own paste", () => {
    const own = [F, "-ve", "@x", '"=1+1', "'quoted'", "plain", "-3", "'=x", "'-abc", "'+H", "''=x", "'-1.5", "' =x", "\uFEFF=x", "'\uFEFF=x"];
    for (const s of own) {
      expect(unguardCell(tsvCell(s)), s).toBe(s);
      expect(parseClipboardGrid(gridToClipboardText([[s]]))).toEqual([[s]]);
    }
  });
});

describe("result tables", () => {
  it("surface fit and SANS rows", () => {
    const r = { param_names: [F], params: [1], fixed: [false], inference: [], level: 0.95, model_name: F, n_points: 1, dof: 0, r2: 1, rmse: 0, chi_sq_red: 1 };
    inert(surfaceResultText(r as unknown as SurfaceFitResult, false));
    const rows = [{ quantity: F, value: -1, error: null, unit: F }];
    inert(rowsToText(rows, "\t"));
    inert(rowsToText(rows, ","), ",");
  });

  it("force-curve CSV writers", () => {
    const res = { unit: "nm", quantities: {}, warnings: [F], notes: ["-1+2"], branches: [], events: 0 } as unknown as ForceResult;
    const table = forceTableCsv(F, res);
    inert(table, ",");
    expect(table).toContain("'-1+2");
    inert(pairsCsv([{ label: F, values: [-1, null] }]), ",");
    expect(forceCurveCsv({ ...res, unit: 'nm),"=1+1' } as ForceResult)).not.toMatch(/,=1\+1/);
  });
});
