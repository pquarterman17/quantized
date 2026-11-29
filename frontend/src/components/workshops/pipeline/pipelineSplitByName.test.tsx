// A Split by a CSV text column is recorded with the column's NAME (#1263). Every reader of the recorded step must
// resolve the pick by that name on the sheet it runs on: the Pipeline's review (it once refused "Column 3 is not
// available" on the recording sheet itself, so Run on stayed disabled), the runner, Repeat last action, and the
// exported script (a clear refusal). Sheets, as pass 18's sv.csv / sv_swap.csv / s1.csv: the recording sheet, the
// same names in another order, and one without the column.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { repeatLastAction, resetLastActionForTests } from "../../../lib/lastAction";
import { pipelineToPython, type PipelineStep } from "../../../lib/pipeline";
import { analyzePipeline } from "../../../lib/pipelineStudio";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { GRP, TEXT_GROUP_DS, VAL } from "../textGroupFixture";
import { executeSteps } from "./executeSteps";
import PipelinePanel from "./PipelinePanel";

vi.mock("../../../store/toasts", () => ({ toast: vi.fn() }));

const AAA = GRP.map((_, i) => (i % 3 === 0 ? "p" : i % 3 === 1 ? "q" : "r"));
// sv_swap: the same text columns in another order (`aaa` first), so the recorded NUMBER names `aaa` there.
const SWAP: Dataset = { ...TEXT_GROUP_DS, id: "sw", name: "sw.csv", data: { ...TEXT_GROUP_DS.data, metadata: { text_columns: { aaa: AAA, grp: GRP } } } };
// s1: no `grp` at all.
const NONE: Dataset = { ...TEXT_GROUP_DS, id: "nb", name: "nb.csv", data: { ...TEXT_GROUP_DS.data, metadata: { text_columns: { aaa: AAA } } } };
const SHEETS = [TEXT_GROUP_DS, SWAP, NONE];

const kidsOf = (name: string) => useApp.getState().datasets.filter((d) => d.name.startsWith(`${name} (`));
const firstColumns = (name: string) => kidsOf(name).map((k) => k.data.values.map((r) => r[0]));

async function recordSplit(): Promise<PipelineStep[]> {
  await useApp.getState().splitDatasetByColumn("tg", 2); // `grp`: the first text column after val, id
  const steps = useApp.getState().macroSteps.slice();
  useApp.getState().stopMacro();
  useApp.setState({ datasets: SHEETS, selectedIds: ["tg"], activeId: "tg" });
  expect(steps).toHaveLength(1);
  expect(steps[0].params).toMatchObject({ op: "split", col: 2, colName: "grp" });
  return steps;
}

beforeEach(() => {
  resetLastActionForTests();
  useApp.setState({
    datasets: SHEETS, folders: [], expandedFolders: [], activeId: "tg", selectedIds: ["tg"], worksheetId: null,
    history: [], future: [], macroSteps: [], macroRecording: true, pipelineRunning: false, pipelineOpen: true,
  });
});

describe("a recorded text Split through the Pipeline review", () => {
  it("is ready on the sheet it was recorded on, and on one with the same names in another order", async () => {
    const steps = await recordSplit();
    for (const sheet of [TEXT_GROUP_DS, SWAP]) {
      const review = analyzePipeline(steps, sheet, SHEETS);
      expect(review.steps[0], sheet.name).toMatchObject({ state: "ready" });
      expect(review.canRun).toBe(true);
    }
  });

  it("refuses with the reason when the sheet has no column of that name, not with a column number", async () => {
    const steps = await recordSplit();
    const review = analyzePipeline(steps, NONE, SHEETS);
    expect(review.steps[0]).toMatchObject({ state: "invalid", issue: "“nb.csv” has no text column named “grp”." });
    expect(review.canRun).toBe(false);
  });

  it("keeps the number check for a real channel (a step with no name)", () => {
    const step = { ...({ id: "s", kind: "transform", label: "Split", code: "", enabled: true } as PipelineStep), params: { op: "split", col: 5, tolerance: null } };
    expect(analyzePipeline([step], TEXT_GROUP_DS, SHEETS).steps[0]).toMatchObject({ state: "invalid", issue: "Column 6 is not available in this step's input." });
  });
});

describe("the Pipeline's Run on, through the panel", () => {
  it("runs on the recording sheet, splits the swapped sheet by name, and is disabled where the name is gone", async () => {
    await recordSplit();
    render(<PipelinePanel />);
    expect(screen.getByRole("button", { name: /Run on tg\.csv/ })).toBeEnabled();
    expect(screen.queryByText("Needs attention")).toBeNull();

    act(() => useApp.setState({ activeId: "sw" }));
    const run = screen.getByRole("button", { name: /Run on sw\.csv/ });
    expect(run).toBeEnabled();
    fireEvent.click(run);
    await waitFor(() => expect(kidsOf("sw.csv")).toHaveLength(2));
    // pandas: df.groupby("grp") on the swapped sheet is A = rows 0..5, B = rows 6..11 (never aaa's p/q/r).
    expect(firstColumns("sw.csv")).toEqual([VAL.slice(0, 6), VAL.slice(6)]);

    act(() => useApp.setState({ activeId: "nb" }));
    expect(screen.getByRole("button", { name: /Run on nb\.csv/ })).toBeDisabled();
    expect(screen.getByText("Needs attention")).toBeInTheDocument();
    expect(screen.getByText("“nb.csv” has no text column named “grp”.")).toBeInTheDocument();
    expect(kidsOf("nb.csv")).toHaveLength(0);
  });
});

describe("the runner (a saved macro or template run), and Repeat last action", () => {
  it("the runner splits the swapped sheet by name and fails closed, with the name, where it is missing", async () => {
    const steps = await recordSplit();
    const ok = await executeSteps(steps, "sw");
    expect(Object.values(ok.log)[0]).toMatchObject({ status: "ok" });
    expect(firstColumns("sw.csv")).toEqual([VAL.slice(0, 6), VAL.slice(6)]);
    const gone = await executeSteps(steps, "nb");
    expect(Object.values(gone.log)[0].status).toBe("failed");
    expect(Object.values(gone.log)[0].note).toContain('no text column named "grp"');
    expect(kidsOf("nb.csv")).toHaveLength(0);
  });

  it("Repeat last action follows the name, and refuses (nothing split) where it is missing", async () => {
    await recordSplit();
    useApp.setState({ selectedIds: ["sw"], activeId: "sw", macroRecording: false });
    expect(await repeatLastAction()).toMatchObject({ ok: true });
    expect(firstColumns("sw.csv")).toEqual([VAL.slice(0, 6), VAL.slice(6)]);
    useApp.setState({ selectedIds: ["nb"], activeId: "nb" });
    const refused = await repeatLastAction();
    expect(refused.ok).toBe(false);
    expect(refused.message).toContain('has no column named "grp"');
    expect(kidsOf("nb.csv")).toHaveLength(0);
  });
});

describe("the exported script", () => {
  it("says what it cannot reproduce for a text split, and runs nothing after it", async () => {
    const steps = await recordSplit();
    const later = { ...steps[0], id: "later", kind: "correction" as const, label: "Corrections", params: { params: { xOff: 1 }, bg: null } };
    const script = pipelineToPython([steps[0], later]);
    expect(script).toContain("NOT REPRODUCED: the split transform has no quantized.api equivalent.");
    expect(script).toContain("not run: it follows step 1");
    expect(script).not.toContain("apply_corrections");
  });
});
