import { describe, expect, it } from "vitest";

import type { TransitionResponse, TransitionRow } from "../../../lib/api/magneticTransition";
import type { DataStruct, Dataset } from "../../../lib/types";
import { endText, markLabel, rowSentence, sig2, tcText, transitionCurves, transitionMarks, transitionProblem, transitionTable } from "./transitionData";

const row = (over: Partial<TransitionRow> = {}): TransitionRow => ({
  method: "steepest", label: "Steepest slope (extreme of dM/dT)", ok: true, t: 119.7, err: 2.34, code: "ok", reason: "", notes: [], ...over,
});
const branch = (label: string, rows: TransitionRow[]) => ({
  label, direction: label.startsWith("cool") ? "cooling" : "warming", n_points: 100, n_rows: 100, t_min: 5, t_max: 250, window_k: 6, window_auto: true,
  spacing_k: 1, noise: 0.01, noise_relative: 0.01, suggested_method: "steepest", suggestion_reason: "why", results: rows,
  curve: { t: [1, 2], m: [3, 4], dmdt: [0, 1] },
} as const);
const res = (branches: ReturnType<typeof branch>[]): TransitionResponse => ({ branches, hysteresis: [], notes: [], suggested_method: "steepest", suggestion_reason: "" } as unknown as TransitionResponse);
const sheet = (xUnit: string, xName = "Temperature"): Dataset => ({
  id: "a", name: "a.dat",
  data: { time: [1, 2], values: [[1], [2]], labels: ["Moment"], units: ["emu"], metadata: { x_column_name: xName, x_column_unit: xUnit } } as DataStruct,
});

describe("transition text", () => {
  it("rounds the error to what it resolves and never shows a bare number with an error", () => {
    expect(tcText(119.7234, 2.34)).toBe("119.7 ± 2.3 K");
    expect(tcText(30.0123, 0.057)).toBe("30.012 ± 0.057 K");
    expect(tcText(30.0123, 0.57)).toBe("30.01 ± 0.57 K");
    expect(tcText(30.0123, null)).toMatch(/^30\.0\d* K$/);
  });
  it("says why there is no number", () => {
    expect(rowSentence(row({ ok: false, t: null, err: null, reason: "No feature." }))).toContain("No feature.");
    expect(rowSentence(row())).toContain("Tc = ");
  });
  it("labels a mark with the symbol, value, error and method", () => {
    expect(markLabel(row(), "warming", false)).toMatch(/^Tc = .* ± .* K \(steepest slope\)$/);
    expect(markLabel(row({ method: "chi_peak", label: "Peak of the susceptibility" }), "cooling", true)).toMatch(/^TN = .*, cooling$/);
  });
});

describe("precision of the setup numbers", () => {
  it("shows two significant figures", () => {
    expect(sig2(4.50172)).toBe("4.5");
    expect(sig2(1.00038)).toBe("1.0");
    expect(sig2(0.00661471)).toBe("0.0066");
    expect(sig2(124.96)).toBe("120");
  });
  it("shows the ends of a sweep to what the spacing resolves", () => {
    expect(endText(299.903289, 1.0)).toBe("300");
    expect(endText(2.00318, 0.1)).toBe("2.0");
  });
});

describe("transition problem", () => {
  it("needs a temperature axis in kelvin", () => {
    expect(transitionProblem(sheet("K"), null, 0)).toBeNull();
    expect(transitionProblem(sheet("degC"), null, 0)).toMatch(/kelvin/);
    expect(transitionProblem(sheet("Oe", "Field"), null, 0)).toMatch(/not a declared temperature/);
    expect(transitionProblem(null, null, 0)).toMatch(/Select a dataset/);
  });
});

describe("transition marks and table", () => {
  it("marks the headline row of each sweep and skips a sweep with no number", () => {
    const r = res([branch("warming", [row()]), branch("cooling", [row({ ok: false, t: null, err: null })])]);
    const m = transitionMarks(r, "a");
    expect(m.lines).toHaveLength(1);
    expect(m.lines[0]).toMatchObject({ axis: "x", value: 119.7, groupId: "transition:a" });
    expect(m.shades[0]).toMatchObject({ x1: 119.7 - 2.34, x2: 119.7 + 2.34, fullHeight: true });
  });
  it("leaves the label place to the shared placement, with labels short enough to sit beside the line", () => {
    const m = transitionMarks(res([branch("warming", [row({ t: 125 })]), branch("cooling", [row({ t: 117 })])]), "a");
    // No place of its own: the reference-line placement moves the labels off the curves and each other.
    expect(m.lines.map((l) => [l.look?.lp, l.look?.la])).toEqual([[undefined, undefined], [undefined, undefined]]);
    expect(m.lines.every((l) => (l.label ?? "").length <= 32)).toBe(true);
    expect(m.lines[0]!.label).toMatch(/warming$/);
  });
  it("writes numbers as numbers and the words as text columns, a refused row with no number", () => {
    const d = transitionTable(res([branch("warming", [row(), row({ method: "sc_step", ok: false, t: null, err: null, reason: "No step." })])]), "a.dat");
    expect(d.values[0]![0]).toBeCloseTo(119.7);
    expect(Number.isNaN(d.values[1]![0]!)).toBe(true);
    const text = d.metadata["text_columns"] as Record<string, string[]>;
    expect(text["File"]).toEqual(["a.dat", "a.dat"]);
    expect(text["Branch"]).toEqual(["warming", "warming"]);
    expect(text["Notes"]![1]).toContain("No step.");
  });
});

describe("smoothed curves worksheet", () => {
  it("carries every temperature sweep, each with its own temperature column", () => {
    const cool = { ...branch("cooling", [row()]), curve: { t: [5, 6, 7], m: [8, 9, 10], dmdt: [1, 1, 1] } };
    const out = transitionCurves(res([branch("warming", [row()]), cool as never]), "M", "emu")!;
    expect(out.data.labels).toEqual(["M (smoothed) [warming]", "dM/dT [warming]", "Temperature [cooling]", "M (smoothed) [cooling]", "dM/dT [cooling]"]);
    expect(out.data.values[2]!.slice(2)).toEqual([7, 10, 1]);
    expect(out.data.values[2]![0]).toBeNaN();
    expect(out.data.time).toEqual([1, 2, Number.NaN]);
    expect(out.columnDesignations).toEqual({ 0: "Y", 1: "Y", 2: "X", 3: "Y", 4: "Y" });
  });
});
