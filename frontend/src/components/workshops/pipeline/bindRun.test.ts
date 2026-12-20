// The studio's Run on another sheet compares it with a SNAPSHOT of the sheet the steps were recorded on, and
// says so (by position) when the source is unknown: record on A, delete A, Run on B must never be silent.

import { beforeEach, describe, expect, it } from "vitest";

import { bindInteractive, MIXED_SOURCE_NOTE, UNKNOWN_SOURCE_NOTE } from "./bindRun";
import { makeStep } from "../../../lib/pipeline";
import { clearPipelineSource, noteRecordingStarted, noteTemplateLoaded } from "../../../lib/pipelineSource";
import type { Dataset } from "../../../lib/types";

const sheet = (id: string, x: [string, string], cols: [string, string][]): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: [0, 1], values: [cols.map(() => 1), cols.map(() => 2)], labels: cols.map((c) => c[0]), units: cols.map((c) => c[1]), metadata: { x_column_name: x[0], x_column_unit: x[1] } },
});
const A = sheet("a", ["x", "mm"], [["signal", "cts"]]);
const B = sheet("b", ["x", "mm"], [["noise", "cts"], ["signal", "cts"]]);
const C = sheet("c", ["x", "cm"], [["signal", "kcts"]]);
const STEPS = [makeStep("fit", "Fit", "", { model: "Gaussian", yKey: 0, xKey: null })];

beforeEach(() => clearPipelineSource());

describe("bindInteractive", () => {
  it("the recorded sheet runs exactly as before (no binding at all)", () => {
    noteRecordingStarted(A);
    expect(bindInteractive(STEPS, A, [A], "name")).toBeNull();
  });

  it("record on A, DELETE A, run on the noise-first sheet: bound by name from the snapshot", () => {
    noteRecordingStarted(A);
    const r = bindInteractive(STEPS, B, [B, C], "name")!;
    expect(r.bind).toMatchObject({ refusal: null, bindings: [1], conform: true, matching: "name" });
    expect(bindInteractive(STEPS, C, [B, C], "name")!.bind.refusal).toContain("needs signal (cts); this file has signal (kcts)");
  });

  it("an unknown source runs by position and says so; too few columns still refuses", () => {
    const wide = [makeStep("fit", "Fit", "", { model: "Gaussian", yKey: 2, xKey: null })];
    for (const arm of [() => noteRecordingStarted(null), () => clearPipelineSource()]) {
      arm();
      const ok = bindInteractive(STEPS, B, [B], "name")!;
      expect(ok.bind).toMatchObject({ refusal: null, matching: "position (no recorded names)" });
      expect(ok.bind.notes).toEqual([UNKNOWN_SOURCE_NOTE]);
      expect(bindInteractive(wide, B, [B], "name")!.bind.refusal).toContain("needs at least 3 columns");
    }
  });

  it("steps recorded on A and then on B (armed twice) are MIXED: by position with a note, even on B", () => {
    const one = [makeStep("fit", "Fit", "", { model: "Gaussian", yKey: 0, xKey: null })];
    const two = [...one, makeStep("fit", "Fit 2", "", { model: "Gaussian", yKey: 0, xKey: null })];
    noteRecordingStarted(A, 0); // first steps from A
    noteRecordingStarted(B, 1); // armed again on B: one more step
    for (const target of [A, B, C]) {
      const r = bindInteractive(two, target, [A, B, C], "name")!;
      expect(r.bind.notes[0]).toBe(MIXED_SOURCE_NOTE(["a.csv", "b.csv"]));
      expect(r.bind.matching).toBe("position (no recorded names)");
    }
    // Undo back to the first step: only A's segment still holds a step, so B is no longer "mixed".
    expect(bindInteractive(one, A, [A, B, C], "name")).toBeNull();
    // Armed again on the SAME sheet is one source.
    noteRecordingStarted(A, 0);
    noteRecordingStarted(A, 1);
    expect(bindInteractive(two, A, [A], "name")).toBeNull();
  });

  it("steps that predate the first arming have no known source", () => {
    noteRecordingStarted(A, 2); // armed over two steps that came from elsewhere (a loaded workspace)
    const three = [...STEPS, ...STEPS, ...STEPS];
    expect(bindInteractive(three, A, [A], "name")!.bind.notes[0]).toBe(UNKNOWN_SOURCE_NOTE);
  });

  it("a template without a recorded input is by position with the template note", () => {
    noteTemplateLoaded("old", undefined);
    expect(bindInteractive(STEPS, B, [B], "name")!.bind.notes[0]).toContain("no recorded column names");
  });
});
