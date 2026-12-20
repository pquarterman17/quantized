// The studio's Run on another sheet compares it with a SNAPSHOT of the sheet each step was recorded on, judged by
// the steps really in the list (their ids), and says so (by position) when the source is unknown or mixed.

import { beforeEach, describe, expect, it } from "vitest";

import { bindInteractive, MIXED_SOURCE_NOTE, UNKNOWN_SOURCE_NOTE } from "./bindRun";
import { makeStep, type PipelineStep } from "../../../lib/pipeline";
import { clearPipelineSource, noteRecordingStarted, noteStepRecorded } from "../../../lib/pipelineSource";
import { noteStepCopied, noteTemplateLoaded, stepSource } from "../../../lib/pipelineSourceLookup";
import { useApp } from "../../../store/useApp";
import type { Dataset } from "../../../lib/types";

const sheet = (id: string, x: [string, string], cols: [string, string][]): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: [0, 1], values: [cols.map(() => 1), cols.map(() => 2)], labels: cols.map((c) => c[0]), units: cols.map((c) => c[1]), metadata: { x_column_name: x[0], x_column_unit: x[1] } },
});
const A = sheet("a", ["x", "mm"], [["signal", "cts"]]);
const B = sheet("b", ["x", "mm"], [["noise", "cts"], ["signal", "cts"]]);
const C = sheet("c", ["x", "cm"], [["signal", "kcts"]]);
const step = (label = "Fit"): PipelineStep => makeStep("fit", label, "", { model: "Gaussian", yKey: 0, xKey: null });
/** Arm the recorder on `ds` and record `n` steps, as the store does. */
function record(ds: Dataset | null, n: number, have: PipelineStep[] = []): PipelineStep[] {
  noteRecordingStarted(have.length);
  const out = [...have];
  for (let i = 0; i < n; i++) { const s = step(`${ds?.id ?? "none"}${i}`); noteStepRecorded(s.id, ds); out.push(s); }
  return out;
}

beforeEach(() => clearPipelineSource());

describe("one source", () => {
  it("the recorded sheet runs exactly as before; another sheet is bound by name from the snapshot (A deleted)", () => {
    const steps = record(A, 1);
    expect(bindInteractive(steps, A, [A], "name")).toBeNull();
    const r = bindInteractive(steps, B, [B, C], "name")!;
    expect(r.bind).toMatchObject({ refusal: null, bindings: [1], conform: true, matching: "name" });
    expect(bindInteractive(steps, C, [B, C], "name")!.bind.refusal).toContain("needs signal (cts); this file has signal (kcts)");
  });
});

describe("mixed sources are judged by the steps really in the list", () => {
  it("record 2 on A and 2 on B: mixed everywhere; delete A's two and the rest are B's steps (Run on A binds by name)", () => {
    const steps = record(B, 2, record(A, 2));
    for (const t of [A, B, C]) expect(bindInteractive(steps, t, [A, B, C], "name")!.bind.notes[0]).toBe(MIXED_SOURCE_NOTE(["a.csv", "b.csv"]));
    const bOnly = steps.slice(2); // A's two deleted
    expect(bindInteractive(bOnly, B, [B], "name")).toBeNull();
    const onA = bindInteractive(bOnly, A, [A], "name")!;
    expect(onA.bind.notes.join(" ")).not.toContain("more than one");
    expect(onA.bind.matching).toBe("name"); // B's steps run on A bound by name, not silently by position
  });

  it("reordering keeps each step with its own sheet", () => {
    const steps = record(B, 1, record(A, 1));
    const swapped = [steps[1]!, steps[0]!];
    expect(bindInteractive(swapped, A, [A], "name")!.bind.notes[0]).toBe(MIXED_SOURCE_NOTE(["b.csv", "a.csv"]));
  });

  it("undo then redo of the list (the same step ids) gives the same answer", () => {
    const steps = record(B, 1, record(A, 1));
    expect(bindInteractive([steps[0]!], A, [A], "name")).toBeNull(); // undone back to A's step
    expect(bindInteractive(steps, A, [A], "name")!.bind.notes[0]).toContain("more than one sheet"); // redone
  });

  it("an expression step added in the studio is authored on the sheet in front of the user; a duplicate follows its original", () => {
    const base = record(A, 1);
    const expr = makeStep("expression", "Add column", "", { name: "d", expr: "A*2" });
    noteStepRecorded(expr.id, B);
    expect(bindInteractive([...base, expr], A, [A, B], "name")!.bind.notes[0]).toBe(MIXED_SOURCE_NOTE(["a.csv", "b.csv"]));
    const copy = step("copy");
    noteStepCopied(base[0]!.id, copy.id);
    expect(bindInteractive([...base, copy], A, [A], "name")).toBeNull();
  });

  it("a disabled step reads nothing, so it does not make the list mixed (enabling it does)", () => {
    const steps = record(B, 1, record(A, 1));
    const off = steps.map((s, i) => (i === 1 ? { ...s, enabled: false } : s));
    expect(bindInteractive(off, A, [A], "name")).toBeNull();
    expect(bindInteractive(steps, A, [A], "name")!.bind.notes[0]).toContain("more than one sheet");
  });
});

describe("unknown sources", () => {
  it("armed with no active sheet, or steps nobody recorded: by position with the note; too few columns refuses", () => {
    const wide = [makeStep("fit", "Fit", "", { model: "Gaussian", yKey: 2, xKey: null })];
    for (const steps of [record(null, 1), [step()]]) {
      const ok = bindInteractive(steps, B, [B], "name")!;
      expect(ok.bind).toMatchObject({ refusal: null, matching: "position (no recorded names)" });
      expect(ok.bind.notes).toEqual([UNKNOWN_SOURCE_NOTE]);
    }
    expect(bindInteractive(wide, B, [B], "name")!.bind.refusal).toContain("needs at least 3 columns");
  });

  it("one unknown step among known ones makes the list unknown, never silently one sheet's", () => {
    const steps = [...record(A, 1), step("loose")];
    expect(bindInteractive(steps, A, [A], "name")!.bind.notes[0]).toBe(UNKNOWN_SOURCE_NOTE);
  });

  it("a template without a recorded input is by position with the template note", () => {
    noteTemplateLoaded("old", undefined);
    expect(bindInteractive([step()], B, [B], "name")!.bind.notes[0]).toContain("no recorded column names");
  });
});

describe("through the real store: each step is credited to the sheet it acted on", () => {
  const fitStep = { kind: "fit" as const, params: { model: "Gaussian", yKey: 0, xKey: null } };
  const reset = (activeId: string) => {
    clearPipelineSource();
    useApp.setState({ datasets: [A, B, C], activeId, selectedIds: [activeId], macroSteps: [], macroRecording: false, pipelineRunning: false });
  };
  const rec = (label: string) => useApp.getState().recordMacro(label, "", fitStep);
  const steps = () => useApp.getState().macroSteps;

  it("arm on A, record, switch to B while still recording, record, stop: Run on A, B and C are all MIXED", () => {
    reset("a");
    useApp.getState().startMacro();
    rec("on A");
    useApp.setState({ activeId: "b" });
    rec("on B");
    useApp.getState().stopMacro();
    for (const t of [A, B, C]) {
      const r = bindInteractive(steps(), t, [A, B, C], "name")!;
      expect(r, t.id).not.toBeNull();
      expect(r.bind.notes[0], t.id).toBe(MIXED_SOURCE_NOTE(["a.csv", "b.csv"]));
      expect(r.bind.matching, t.id).toBe("position (no recorded names)");
    }
  });

  it("arm on A, switch to B at once, every step on B: Run on B has no note, Run on A compares by name with B's columns", () => {
    reset("a");
    useApp.getState().startMacro();
    useApp.setState({ activeId: "b" });
    rec("on B 1");
    rec("on B 2");
    useApp.getState().stopMacro();
    expect(bindInteractive(steps(), B, [A, B, C], "name")).toBeNull();
    const onA = bindInteractive(steps(), A, [A, B, C], "name")!;
    expect(onA.bind.matching).toBe("name");
    expect(onA.bind.notes.join(" ")).not.toContain("more than one");
    // B's step reads column 0 of B ("noise"): A has no "noise", so the run is refused with the reason (not by position).
    expect(onA.bind.refusal).toContain("needs noise (cts); this file has");
  });

  it("a recording with no active sheet has no known source", () => {
    reset("a");
    useApp.getState().startMacro();
    useApp.setState({ activeId: null });
    rec("nowhere");
    useApp.getState().stopMacro();
    expect(bindInteractive(steps(), A, [A], "name")!.bind.notes[0]).toBe(UNKNOWN_SOURCE_NOTE);
  });

  it("a formula column added while recording is part of that sheet's snapshot when the recorder stops (every sheet recorded on)", () => {
    reset("a");
    useApp.getState().startMacro();
    rec("on A");
    useApp.setState({ activeId: "b" });
    rec("on B");
    // Both sheets gain a column during the recording, after their steps were recorded.
    const grown = (d: Dataset): Dataset => ({ ...d, data: { ...d.data, labels: [...d.data.labels, "added"], units: [...d.data.units, "cts"] } });
    useApp.setState({ datasets: [grown(A), grown(B), C] });
    useApp.getState().stopMacro();
    const labelsOf = (id: string) => stepSource(steps().find((s) => s.label === id)!.id)!.example!.data.labels;
    expect(labelsOf("on A")).toEqual(["signal", "added"]);
    expect(labelsOf("on B")).toEqual(["noise", "signal", "added"]);
  });
});
