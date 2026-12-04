// Columns added through Set Column Values (the dialog's real Add column button and its
// complex-parts button), exported as a script (plan item 33): the app's cells and units and
// the headless script's are the same. The columns are recorded as the dialog records them
// (`derived: true`, with the unit the app computed), the recorded steps go through the real
// `pipelineToPython`, and the app's worksheet and the script are pinned in
// tests/fixtures/wire/pipeline_derived_round_trip.json, which
// tests/test_pipeline_derived_round_trip.py runs headless on the same CSV.
// Rewrite with `QZ_WRITE_FIXTURES=1 npx vitest run <this file>`.
//
// Also: a propagated column (the formula bar's and Set Column Values' "± errors" option) is exported as two
// formula columns, the value and its σ, and the script's σ equals the app's (rtol 1e-12). A step recorded
// before the σ formula was kept, or one whose σ formula the script cannot evaluate, is refused with its reason.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "../../../lib/formulaRefs"; // the lazy complex evaluator (contract C9)
import { COMPLEX_SPLIT_LABEL } from "../../../lib/formulaComplexNames";
import { makeStep, pipelineToPython, type PipelineStep } from "../../../lib/pipeline";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import SetColumnValuesDialog from "./SetColumnValuesDialog";
import WorksheetPane from "./WorksheetPane";

vi.mock("../../../store/toasts", () => ({ toast: vi.fn() }));

const FIXTURE = join(__dirname, "..", "..", "..", "..", "..", "tests", "fixtures", "wire", "pipeline_derived_round_trip.json");
const CSV = "f,R,X,dR\n" + [10, 100, 1000, 1e4, 1e5].map((f, i) => `${f},${50 + 5 * i},${-20 + 7 * i},${0.5 + 0.25 * i}`).join("\n") + "\n";

const book = (): Dataset => {
  const [head, ...rows] = CSV.trim().split("\n");
  const cells = rows.map((r) => r.split(",").map(Number));
  return {
    id: "in",
    name: "z.csv",
    data: { time: cells.map((r) => r[0]), values: cells.map((r) => r.slice(1)), labels: head.split(",").slice(1), units: ["Ω", "Ω", "Ω"], metadata: { xUnit: "Hz" } },
    errorRoles: [{ channel: 2, target: 0, axis: "y", side: "both" }], // dR is R's symmetric error column
    fitSpec: { model: "Gaussian", params: [2, -1.25e-7, 0.5], yKey: 0, exitFlag: 1 }, // the saved fit that fit("Gaussian", ...) reads
  };
};
const st = () => useApp.getState();
const ds = () => st().datasets.find((d) => d.id === "in")!;
const IMPORT = makeStep("import", "Import z.csv", 'qz.import("z.csv")', { name: "z.csv" });

/** The real entry point: type a name and a formula, press Add column (or the complex-parts button). */
async function addThroughDialog(name: string, expr: string, opts: { parts?: boolean; propagate?: boolean } = {}) {
  const user = userEvent.setup();
  const before = ds().formulas?.length ?? 0;
  const view = render(<SetColumnValuesDialog ds={ds()} target={{ kind: "new" }} xName="f" onClose={() => undefined} />);
  await screen.findByRole("dialog");
  await user.type(screen.getByLabelText("Column name"), name);
  fireEvent.change(screen.getByLabelText(/=$/), { target: { value: expr } });
  if (opts.propagate) await user.click(screen.getByRole("checkbox"));
  const button = opts.parts ? await screen.findByRole("button", { name: COMPLEX_SPLIT_LABEL }) : await screen.findByRole("button", { name: "Add column" });
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
  await waitFor(() => expect(ds().formulas?.length).toBe(before + (opts.parts ? 2 : opts.propagate ? 2 : 1)));
  view.unmount();
}

/** The formula bar (fit() is resolved there, not in Set Column Values): type the name and formula, press Add column. */
async function addThroughBar(name: string, expr: string, opts: { propagate?: boolean } = {}) {
  const user = userEvent.setup();
  const before = ds().formulas?.length ?? 0;
  const view = render(<WorksheetPane datasetId="in" />);
  await user.type(screen.getByRole("textbox", { name: "New column name" }), name);
  await user.type(screen.getByRole("textbox", { name: "Formula" }), expr.replace(/[{[]/g, "$&$&"));
  if (opts.propagate) await user.click(screen.getByRole("button", { name: "± errors" }));
  await user.click(screen.getByRole("button", { name: "Add column" }));
  await waitFor(() => expect(ds().formulas?.length).toBe(before + (opts.propagate ? 2 : 1)));
  view.unmount();
}

beforeEach(() => {
  useApp.setState({ datasets: [book()], folders: [], activeId: "in", selectedIds: ["in"], history: [], future: [], macroRecording: true, macroSteps: [], pipelineRunning: false, status: "" });
});

const REAL = [
  ["dbl", "2 * A"],
  ["rate", "A / x"],
  ["reA", "re(A)"], // the part functions of a real column: the app's values, not a refusal
  ["imA", "im(A)"],
  ["cjB", "conj(B)"],
  ["absB", "abs(B)"],
  ["argB", "arg(B)"], // 0 or pi by sign (B changes sign down the rows)
  ["mag", "abs(complex(A, B))"],
  ["bad", "A + x"], // ohm + Hz: added WITHOUT a unit
  ["smooth", "savgol(A, 3, 1)"], // whole-column signal functions (lib/formulaSignal.ts): the script computes them too
  ["peak", "cummax(B)"],
  ["top", "movmax(A, 1, 1)"],
  ["edge", "savgol(A, 3, 1, mirror)"], // a boundary mode: the script passes it to scipy
  ["fill", "savgol(A, 3, 1, constant, -2.5)"], // the fill value: scipy's cval
  ["pf", "percfilt(A, 3, 50, mirror)"], // the percentile and FFT filters: the script runs scipy / numpy
  ["lowp", "fftlow(B, 0.3)"],
  ["band", "fftband(A, 0.1, 0.4)"],
  ["lo", "lowess(A, 0.8, 3)"], // against x; the script needs the statsmodels extra (in the dev group)
  ["avg3", "movavg(A, 1, 1)"], // the moving-window family, formerly app-only in a script
  ["sd3", "movsd(B, 1, 1)"],
  ["slp", "movslope(A, 2, 2)"],
  ["ema", "emovavg(A, 3)"],
] as const;
// Each also adds its propagated σ column (first order, uncorrelated, from dR); the script adds it as a second formula.
const PROPAGATED = [
  ["twiceE", "2 * A"],
  ["prodE", "A * B"],
  ["lnE", "log(A)"],
  ["rootE", "sqrt(A) + exp(A / 100)"],
] as const;

// fit("Model", "p") reads the saved fit: the step keeps its numbers and the script writes each as a constant
// (a negative one and one with an exponent included).
const FITTED = [
  ["scaled", 'A * fit("Gaussian", "p0")'],
  ["shifted", 'A + fit("Gaussian", "p1") * x'],
  ["modelled", 'fitval("Gaussian", x * 1e-5) * 3 - 1'], // the fitted MODEL at an expression: the script writes the model out
] as const;

describe("a column added through Set Column Values, exported as a script", () => {
  it("reproduces every cell and unit (real, part-of-real and complex formulas); pins the fixture", async () => {
    for (const [name, expr] of REAL) await addThroughDialog(name, expr);
    await addThroughDialog("Z", "complex(A, B) * exp(complex(0, x / 1e4))", { parts: true });
    for (const [name, expr] of PROPAGATED) await addThroughDialog(name, expr, { propagate: true });
    for (const [name, expr] of FITTED) await addThroughBar(name, expr);
    await addThroughBar("fitE", 'A * fit("Gaussian", "p2") + x * fit("Gaussian", "p1")', { propagate: true });
    const recorded = st().macroSteps;
    expect(recorded.map((s) => s.params.derived)).toEqual(Array(REAL.length + 2 + PROPAGATED.length + FITTED.length + 1).fill(true));
    const steps: PipelineStep[] = [IMPORT, ...recorded];
    const script = pipelineToPython(steps);
    expect(script).not.toContain("NOT REPRODUCED");
    expect(script).not.toContain("fit(");
    expect(script).not.toContain("fitval");
    // The app's own units travel with the formulas.
    const out = ds().data;
    const unitOf = (n: string) => out.units[out.labels.indexOf(n)];
    expect(unitOf("dbl")).toBe("Ω");
    expect(unitOf("rate")).not.toBe("");
    expect(unitOf("bad")).toBe("");
    expect(script).toContain('"unit": "Ω"');
    expect(script).toContain("WITHOUT a unit");
    const wire = (v: number) => (Number.isNaN(v) ? "NaN" : v);
    const added = out.labels.slice(3);
    const fixture = {
      csv: CSV,
      app: { time: out.time, labels: out.labels, units: out.units, values: out.values.map((r) => r.map(wire)), added },
      script,
    };
    expect(out.values.every((r) => r.every((v) => Number.isFinite(v)))).toBe(true);
    const text = JSON.stringify(fixture, null, 1) + "\n";
    if (process.env.QZ_WRITE_FIXTURES === "1") writeFileSync(FIXTURE, text);
    expect(text).toBe(readFileSync(FIXTURE, "utf8"));
  }, 60_000); // about thirty columns through the real dialog: slower than the general limit on a busy machine

  it("an old propagated step (no σ formula kept), and an app-only σ formula, are refused with their reasons", async () => {
    await addThroughDialog("twice", "2 * A", { propagate: true });
    const step = st().macroSteps[0];
    expect(step.params.propagate).toBe(true);
    expect(step.params.sigmaExpr).toBe("abs(2 * C)");
    expect(pipelineToPython([IMPORT, step])).not.toContain("NOT REPRODUCED");
    const { sigmaExpr: _sigmaExpr, sigmaUnit: _sigmaUnit, ...old } = step.params;
    const refused = pipelineToPython([IMPORT, { ...step, params: old }]);
    expect(refused).toContain("NOT REPRODUCED: derived column: it was recorded before its propagated error formula was kept");
    expect(refused).not.toContain("add_formula_columns");
    const appOnly = pipelineToPython([IMPORT, { ...step, params: { ...step.params, sigmaExpr: "rng(A)" } }]);
    expect(appOnly).toContain("NOT REPRODUCED: derived column: its propagated error formula");
    expect(appOnly).toContain("propagated error formula");
    const fitted = pipelineToPython([IMPORT, { ...step, params: { ...step.params, sigmaExpr: 'fit("m", "p0") * C' } }]);
    expect(fitted).toContain("NOT REPRODUCED: derived column: its propagated error column: it reads a fitted value, fit(), and the step did not keep");
  });

  it("fit(): written as its numbers; fitval(), a step with no kept numbers and a missing parameter are refused with their reasons", async () => {
    await addThroughBar("scaled", 'A * fit("Gaussian", "p0")');
    const step = st().macroSteps[0];
    expect(step.params.fits).toEqual([{ model: "Gaussian", paramNames: ["A", "μ", "σ"], params: [2, -1.25e-7, 0.5] }]);
    const ok = pipelineToPython([IMPORT, step]);
    expect(ok).not.toContain("NOT REPRODUCED");
    expect(ok).toContain('"A * 2"');
    const { fits: _fits, ...old } = step.params;
    expect(pipelineToPython([IMPORT, { ...step, params: old }])).toContain("NOT REPRODUCED: derived column: it reads a fitted value, fit(), and the step did not keep the fit's numbers");
    expect(pipelineToPython([IMPORT, { ...step, params: old }])).toContain("delete the column and add it again to export it");
    // fitval() with no kept model formula (a step recorded before it was kept), and a model with no closed form, are refused.
    const model = pipelineToPython([IMPORT, { ...step, params: { ...step.params, expr: 'fitval("Gaussian", x)' } }]);
    expect(model).toContain("NOT REPRODUCED: derived column: fitval(\"Gaussian\") needs the model's formula, which the step did not keep");
    expect(model).toContain("delete the column and add it again to export it"); // what to do about a step recorded earlier
    const unread = pipelineToPython([IMPORT, { ...step, params: { ...step.params, expr: "fitval(x)" } }]);
    expect(unread).toContain("NOT REPRODUCED: derived column: it has a fitval() call the script cannot read");
    await addThroughBar("model", 'fitval("Gaussian", A + fitval("Gaussian", x) * 0) + fit("Gaussian", "p0")');
    const nested = st().macroSteps[1];
    expect(nested.params.fits).toEqual([{ model: "Gaussian", paramNames: ["A", "μ", "σ"], params: [2, -1.25e-7, 0.5], expr: "p0*exp(-((x - p1)**2)/(2*p2**2))" }]);
    const nestedScript = pipelineToPython([IMPORT, nested]);
    expect(nestedScript).not.toContain("NOT REPRODUCED");
    expect(nestedScript).not.toContain("fit");
    const bad = pipelineToPython([IMPORT, { ...step, params: { ...step.params, expr: 'A * fit("Gaussian", "nope")' } }]);
    expect(bad).toContain('NOT REPRODUCED: derived column: fit "Gaussian" has no usable value for "nope"');
  });

});
