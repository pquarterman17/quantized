// Computed √Y error and Poisson fit weights on RATE data (cps): the error is of the COUNTS behind Y,
// sqrt(N)/t for N = Y t, not sqrt(Y). Truths are worked from the counts, not from the app's formula:
//   epytaxy_xrr 67220.105 cps at 9.5 s = 638591 counts -> sqrt(638591)/9.5 = 84.12 cps
//   peakpo_feooh 11.19 cps at 37.995 s = 425.1 counts   -> sqrt(425.1)/37.995 = 0.5427 cps

import { beforeEach, describe, expect, it } from "vitest";

import { executeSteps } from "../components/workshops/pipeline/executeSteps";
import { dyForFit } from "../lib/fitweights";
import { makeStep } from "../lib/pipeline";
import type { Dataset } from "../lib/types";
import { addComputedError } from "./computedErrorRun";
import { useApp } from "./useApp";

const sheet = (id: string, unit: string, y: number[], metadata: Record<string, unknown>): Dataset => ({
  id,
  name: `${id}.xrdml`,
  data: { time: y.map((_, i) => i), values: y.map((v) => [v]), labels: ["Intensity"], units: [unit], metadata },
});
const col = (id: string, c: number) => useApp.getState().datasets.find((d) => d.id === id)!.data.values.map((r) => r[c]);

beforeEach(() => {
  useApp.setState({ datasets: [], activeId: null, status: "", history: [], future: [], errKeys: {}, hiddenChannels: [], macroRecording: true, macroSteps: [], plotWindows: [] });
});

describe("√Y error on a rate", () => {
  it("uses the counting time: 67220.105 cps at 9.5 s is ±84.1, and a faint point is not floored at 1 cps", async () => {
    useApp.setState({ datasets: [sheet("a", "cps", [638591 / 9.5, 82 / 9.5, 0], { counting_time: 9.5 })], activeId: "a" });
    expect((await addComputedError("a", 0, "sqrt")).ok).toBe(true);
    const e = col("a", 1);
    expect(e[0]).toBeCloseTo(Math.sqrt(638591) / 9.5, 9);
    expect(e[0]).toBeCloseTo(84.1, 1);
    expect(e[1]).toBeCloseTo(Math.sqrt(82) / 9.5, 9); // 0.953, not 2.94
    expect(e[2]).toBeCloseTo(1 / 9.5, 9); // zero counts: one count, not one cps
    expect(useApp.getState().status).toMatch(/9\.5 s counted per point/);
  });

  it("peakpo_feooh: 11.19 cps at 37.995 s is ±0.54", async () => {
    useApp.setState({ datasets: [sheet("p", "cps", [11.18568233], { counting_time: 37.995 })], activeId: "p" });
    await addComputedError("p", 0, "sqrt");
    expect(col("p", 1)[0]).toBeCloseTo(0.5427, 3);
  });

  it("raw counts keep sqrt(Y) exactly, with the old formula", async () => {
    useApp.setState({ datasets: [sheet("c", "counts", [113, 0, 16], { counting_time: 1 })], activeId: "c" });
    await addComputedError("c", 0, "sqrt");
    expect(col("c", 1)).toEqual([Math.sqrt(113), 1, 4]);
    expect(useApp.getState().datasets[0].formulas?.[0].expr).toBe("sqrt(max(A, 1))");
    expect(useApp.getState().status).not.toMatch(/relative/);
  });

  it("an unknown counting time keeps sqrt(Y) and says the bars are only relative", async () => {
    useApp.setState({ datasets: [sheet("u", "cps", [100, 4], {})], activeId: "u" });
    await addComputedError("u", 0, "sqrt");
    expect(col("u", 1)).toEqual([10, 2]);
    expect(useApp.getState().status).toMatch(/only relative/);
  });

  it("a recorded step replays with THE TARGET file's counting time", async () => {
    useApp.setState({ datasets: [sheet("a", "cps", [100], { counting_time: 10 })], activeId: "a" });
    await addComputedError("a", 0, "sqrt");
    expect(col("a", 1)[0]).toBeCloseTo(Math.sqrt(1000) / 10, 9);
    const step = useApp.getState().macroSteps.at(-1)!;
    useApp.setState({ datasets: [sheet("b", "cps", [100], { counting_time: 40 })], activeId: "b" });
    await executeSteps([makeStep("expression", step.label, step.code, step.params)], "b");
    expect(col("b", 1)[0]).toBeCloseTo(Math.sqrt(4000) / 40, 9); // 1.581, not the 3.162 of the 10 s file
  });

  it("an old recorded step (no error source) still replays with its stored formula", async () => {
    useApp.setState({ datasets: [sheet("o", "cps", [100], { counting_time: 40 })], activeId: "o" });
    const params = { name: "√(Intensity)", expr: "sqrt(max(A, 1))", errorOf: "A" };
    await executeSteps([makeStep("expression", "Add error", "", params)], "o");
    expect(col("o", 1)).toEqual([10]);
    expect(useApp.getState().datasets[0].errorRoles).toEqual([{ channel: 1, target: 0, axis: "y", side: "both" }]);
  });
});

describe("Poisson fit weights on a rate", () => {
  it("equal the computed √Y error column for the same sheet", async () => {
    const d = sheet("w", "cps", [638591 / 9.5, 82 / 9.5, 3], { counting_time: 9.5 });
    const { dy, note } = dyForFit(d, 0, { mode: "poisson" });
    expect(note).toBeUndefined();
    useApp.setState({ datasets: [d], activeId: "w" });
    await addComputedError("w", 0, "sqrt");
    dy!.forEach((v, i) => expect(v).toBeCloseTo(col("w", 1)[i]!, 9));
  });

  it("raw counts are unchanged; an unknown scale gives the relative weights and a note", () => {
    expect(dyForFit(sheet("r", "counts", [113, 0], {}), 0, { mode: "poisson" }).dy).toEqual([Math.sqrt(113), 1]);
    const u = dyForFit(sheet("r", "cps", [100], {}), 0, { mode: "poisson" });
    expect(u.dy).toEqual([10]);
    expect(u.note).toMatch(/unknown/);
  });
});
