// "Run pipeline" in the app and the exported Python script fit the SAME thing
// (gap audit 4 lane E re-review, M2). One recorded pipeline — an import and a
// Gaussian fit with user starts, bounds and a HELD σ — goes through:
//   1. the app's replay (`executeSteps`), capturing the request it sends to
//      POST /api/fitting/fit;
//   2. the exporter (`pipelineToPython`).
// Both, plus the data as a CSV, are pinned in `__fixtures__/pipelineFitParity
// .json`; tests/test_pipeline_fit_parity.py runs the script AND posts the
// app's request to the real endpoint, and requires the same parameters.
// Rewrite with `QZ_WRITE_FIXTURES=1 npx vitest run <this file>`.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { makeStep, pipelineToPython, type PipelineStep } from "../../../lib/pipeline";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { executeSteps } from "./executeSteps";

vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  fitModel: vi.fn(),
}));

import { fitModel } from "../../../lib/api";

const FIXTURE = join(__dirname, "..", "..", "..", "lib", "__fixtures__", "pipelineFitParity.json");

// A peak on a sloped baseline, exact in binary (x on a 0.25 grid).
const X = Array.from({ length: 41 }, (_, i) => i * 0.25);
const Y = X.map((x) => Math.round((3 + 0.4 * x + 50 * Math.exp(-0.5 * ((x - 4.6) / 0.9) ** 2)) * 1e6) / 1e6);
const DATA: DataStruct = {
  time: X,
  values: Y.map((y) => [y]),
  labels: ["signal"],
  units: [""],
  metadata: {},
};
const CSV = ["x,signal", ...X.map((x, i) => `${x},${Y[i]}`)].join("\n") + "\n";

const STEPS: PipelineStep[] = [
  makeStep("import", "Import peak.csv", 'qz.import("peak.csv")', { name: "peak.csv" }),
  makeStep("fit", "Fit Gaussian", 'qz.fit("Gaussian")', {
    model: "Gaussian", p0: [45, 4.5, 0.6], yKey: 0, xKey: null,
    lower: [0, null, 0.05], upper: [null, null, 5], fixed: [false, false, true], statsVersion: 2,
  }),
];

// The same data with σ tied to the height (fit window ▸ Ties).
const TIED_STEPS: PipelineStep[] = [
  STEPS[0]!,
  makeStep("fit", "Fit Gaussian", 'qz.fit("Gaussian")', {
    model: "Gaussian", p0: [45, 4.5, 1], yKey: 0, xKey: null,
    lower: [0, null, null], upper: [null, null, null], fixed: [false, false, false],
    constraints: ["", "", "A/50"], statsVersion: 2,
  }),
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fitModel).mockResolvedValue({ params: [1, 2, 3], R2: 0.9 });
  useApp.setState({
    datasets: [{ id: "a", name: "peak.csv", data: DATA }],
    activeId: "a", xKey: null, yKeys: null, seriesOrder: null,
  });
});

describe("Run pipeline and the exported script", () => {
  it("send the recorded starts, bounds and held flags (pinned for the Python run)", async () => {
    await executeSteps(STEPS, "a");
    const request = vi.mocked(fitModel).mock.calls[0][0];
    expect(request).toMatchObject({ p0: [45, 4.5, 0.6], lower: [0, null, 0.05], upper: [null, null, 5], fixed: [false, false, true] });
    vi.mocked(fitModel).mockClear();
    await executeSteps(TIED_STEPS, "a");
    const tied = { request: vi.mocked(fitModel).mock.calls[0][0], script: pipelineToPython(TIED_STEPS) };
    expect(tied.request).toMatchObject({ constraints: ["", "", "A/50"] });
    expect(tied.script).toContain('constraints=["", "", "A/50"]');
    const fixture = { csv: CSV, request, script: pipelineToPython(STEPS), tied };
    const text = JSON.stringify(fixture, null, 1) + "\n";
    if (process.env.QZ_WRITE_FIXTURES === "1") writeFileSync(FIXTURE, text);
    expect(text).toBe(readFileSync(FIXTURE, "utf8"));
  });

  // A step records all-free flags only when the model holds by default; without
  // them the server would hold that parameter again.
  it("replays recorded all-free flags", async () => {
    const free = makeStep("fit", "Fit", "", { ...STEPS[1].params, fixed: [false, false, false] });
    await executeSteps([free], "a");
    expect(vi.mocked(fitModel).mock.calls[0][0]).toMatchObject({ fixed: [false, false, false] });
  });
});

// The start logic (review of headless replay): an automatic fit of this noisy exponential (true A=0.71,
// τ=0.76, C=0) starts badly from the automatic guess, and the app retries from the model's catalogue start.
// tests/test_pipeline_fit_parity.py requires the exported script to land where the app's request does.
const FALLBACK = join(__dirname, "..", "..", "..", "lib", "__fixtures__", "pipelineFitFallback.json");
const FX = Array.from({ length: 60 }, (_, i) => 0.5 + (i * 9.5) / 59);
const FY = [-1794.7632, 1325.6995, 843.8318, -236.8182, 572.4716, 210.8345, -402.5482, 725.2152, -221.0039, -232.6811, -571.36, 348.799, -55.5551, 422.6911, -420.0774, 126.2011, -615.7668, 669.3018, 200.4468, 319.9649, 396.8863, -626.313, 721.1238, 1692.2323, -983.9265, -998.595, -768.7897, 1037.1524, 611.4684, 1432.0367, 1320.9266, 1130.6578, 1414.9619, 1365.7047, 2481.2517, 1445.9943, 2504.1003, 3657.3327, 5624.7566, 4751.6864, 5774.2643, 7703.6507, 10746.8205, 12228.6266, 16302.321, 17567.5615, 24246.0497, 29702.8202, 34727.432, 44325.3775, 55540.0493, 67605.6176, 84214.7254, 104925.8802, 127728.3995, 157414.4301, 194248.8328, 241265.5993, 297465.5193, 367708.9004];

describe("an automatic fit with a poor first guess", () => {
  it("is replayed with no start at all, so both sides use the same start logic", async () => {
    const steps = [
      makeStep("import", "Import growth.csv", 'qz.import("growth.csv")', { name: "growth.csv" }),
      makeStep("fit", "Fit Exponential Growth", 'qz.fit("Exponential Growth")', { model: "Exponential Growth", p0: null, yKey: 0, xKey: null, statsVersion: 2 }),
    ];
    useApp.setState({ datasets: [{ id: "a", name: "growth.csv", data: { ...DATA, time: FX, values: FY.map((v) => [v]) } }] });
    await executeSteps(steps, "a");
    const request = vi.mocked(fitModel).mock.calls[0][0];
    expect(request).not.toHaveProperty("p0");
    const csv = ["x,signal", ...FX.map((v, i) => `${v},${FY[i]}`)].join("\n") + "\n";
    const text = JSON.stringify({ csv, request, script: pipelineToPython(steps) }, null, 1) + "\n";
    if (process.env.QZ_WRITE_FIXTURES === "1") writeFileSync(FALLBACK, text);
    expect(text).toBe(readFileSync(FALLBACK, "utf8"));
  });
});
