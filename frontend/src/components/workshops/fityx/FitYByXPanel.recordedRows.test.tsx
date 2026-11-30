// Acceptance pass 22, W1: "Edit / rerun…" on a saved Fit Y by X result with the tool CLOSED said it reopened on the
// recorded rows but the tool read the live ones. Driven through the real result panel and the real tool window.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { sanitizeAnalysisResults } from "../../../lib/analysisResult";
import { seedAnalysisSelection, useAnalysisSelection } from "../../../store/analysisSelection";
import { useFitYByXStore } from "../../../store/fitYByX";
import { useApp } from "../../../store/useApp";
import AnalysisResultPanel from "../analysisresults/AnalysisResultPanel";
import { typeRowRange } from "../analysisselection/rangeTestkit";
import { TEXT_GROUP_DS } from "../textGroupFixture";
import FitYByXPanel from "./FitYByXPanel";

const { anovaMock } = vi.hoisted(() => ({ anovaMock: vi.fn() }));
vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  statsAnova: anovaMock,
  statsLevene: vi.fn().mockResolvedValue({ W: 0.1, p: 0.8, center: "median", n_groups: 2, method: "Brown-Forsythe" }),
  statsTukey: vi.fn().mockResolvedValue({ pairs: [], n_groups: 2, alpha: 0.05 }),
  statsRecommend: vi.fn().mockResolvedValue({ recommendation: "One-way ANOVA", endpoint: "/api/stats/anova", parametric: true, n_groups: 2, paired: false, checks: { alpha: 0.05, shapiro_p: [0.5, 0.6] }, reasons: [] }),
}));

function Host() {
  const open = useFitYByXStore((s) => s.open);
  return <>{open && <FitYByXPanel />}<AnalysisResultPanel /></>;
}
const pick = (name: string, label: string) => {
  const select = screen.getByRole("combobox", { name });
  const option = Array.from(select.querySelectorAll("option")).find((o) => o.textContent === label);
  fireEvent.change(select, { target: { value: option!.getAttribute("value") } });
};
const sent = () => (anovaMock.mock.calls.at(-1)?.[0] ?? []) as number[][];
const inputText = () => screen.getByLabelText("Analysis input").textContent ?? "";
const RECORDED = [3, 4, 5, 6, 7, 8, 9, 10]; // 0-based: rows 4-11 of 12
// The groups on those rows, as `scipy.stats.f_oneway([10, 11, 12], [20, 21, 22, 30, 31])` takes them (F = 18.99335106).
const GROUPS = [[10, 11, 12], [20, 21, 22, 30, 31]];

async function savedUnderRows() {
  const first = render(<FitYByXPanel />);
  pick("Y (response)", "val");
  pick("X (factor)", "grp");
  // The range is the tool's own (rows 4-11, typed in its section), not the worksheet's.
  await typeRowRange("fit-y-by-x", RECORDED[0]! + 1, RECORDED.at(-1)! + 1);
  await waitFor(() => expect(sent()).toEqual(GROUPS));
  const save = await screen.findByRole("button", { name: "Save result" });
  await waitFor(() => expect(save).toBeEnabled());
  fireEvent.click(save);
  const [saved] = sanitizeAnalysisResults(JSON.parse(JSON.stringify(useApp.getState().analysisResults)));
  first.unmount();
  useFitYByXStore.getState().setOpen(false); // the user closes the tool
  return saved!;
}

async function reopen(saved: Awaited<ReturnType<typeof savedUnderRows>>) {
  useApp.setState({ analysisResults: [saved], openAnalysisResultId: saved.id, activeId: "tg" });
  render(<Host />);
  expect(screen.queryByRole("combobox", { name: "X (factor)" })).toBeNull();
  anovaMock.mockClear();
  fireEvent.click(await screen.findByRole("button", { name: "Edit / rerun…" }));
  await screen.findByRole("combobox", { name: "X (factor)" });
}

beforeEach(() => {
  vi.clearAllMocks();
  anovaMock.mockResolvedValue({ fStat: 40, df1: 1, df2: 10, pValue: 0.0001, reject: true });
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useApp.setState({ datasets: [TEXT_GROUP_DS], activeId: "tg", reports: [], analysisResults: [], openAnalysisResultId: null, status: "", selection: null });
  useFitYByXStore.setState({ open: true, request: null });
});

describe("Fit Y by X saved result reopened with the tool closed", () => {
  it("no request ever carries a value from outside the recorded rows", async () => {
    const saved = await savedUnderRows();
    await reopen(saved);
    await waitFor(() => expect(sent()).toEqual(GROUPS)); // settled on the recorded rows
    for (const call of anovaMock.mock.calls) for (const v of (call[0] as number[][]).flat()) expect(GROUPS.flat()).toContain(v);
  });

  it("with no worksheet selection at all, the recorded window is still what the tool reads", async () => {
    const saved = await savedUnderRows();
    useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
    await reopen(saved);
    await waitFor(() => expect(sent()).toEqual(GROUPS));
    expect(inputText()).toContain("rows 4-11");
  });

  it("with the tool left open, the same click lands on the recorded rows", async () => {
    const saved = await savedUnderRows();
    useFitYByXStore.getState().setOpen(true);
    useApp.setState({ analysisResults: [saved], openAnalysisResultId: saved.id, activeId: "tg" });
    render(<Host />);
    await screen.findByRole("combobox", { name: "X (factor)" });
    useAnalysisSelection.getState().updateItem("tg", { rowRange: { from: 0, to: 4 } }, "fit-y-by-x");
    anovaMock.mockClear();
    fireEvent.click(await screen.findByRole("button", { name: "Edit / rerun…" }));
    await waitFor(() => expect(sent()).toEqual(GROUPS));
    expect(inputText()).toContain("rows 4-11");
    expect(useApp.getState().status).toMatch(/reopened on the recorded rows 4-11/);
  });

  for (const [name, live] of [["none", null], ["another window's rows 1-5", { from: 0, to: 4 }]] as const) {
    it(`reads the recorded rows, not another window's range (${name}), and the status is true`, async () => {
      const saved = await savedUnderRows();
      if (live) {
        seedAnalysisSelection("peaks", "tool-default");
        useAnalysisSelection.getState().updateItem("tg", { rowRange: live }, "peaks");
      }
      await reopen(saved);
      await waitFor(() => expect(sent()).toEqual(GROUPS));
      expect(inputText()).toContain("rows 4-11");
      expect(useApp.getState().status).toMatch(/reopened on the recorded rows 4-11/);
    });
  }
});
