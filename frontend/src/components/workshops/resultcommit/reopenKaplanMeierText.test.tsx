// "Open in Statistical tests" for a Kaplan-Meier curve grouped by a CSV TEXT column. The recorded picks name the
// text column ("arm"), so the panel reopens on exactly that grouping while the column is still there under its
// name, finds it again BY NAME when it only moved (exact name first, else a unique case-insensitive match), and fails
// closed (no settings, the reason shown, Replace off) once it is renamed, gone or ambiguous.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { KaplanMeierCurve } from "../../../lib/api/statsTestsSurvival";
import type { Dataset } from "../../../lib/types";
import { useStatsTestsStore } from "../../../store/statsTests";
import { useToolReopen } from "../../../store/toolReopen";
import { openCommittedResultInTool } from "../../../store/toolReopenOpen";
import { useApp } from "../../../store/useApp";
import StatsTestsPanel from "../statstests/StatsTestsPanel";

const { runMock } = vi.hoisted(() => ({ runMock: vi.fn() }));
vi.mock("../../../lib/api/statsTests", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/statsTests")>()),
  runStatsTest: runMock,
}));

const CURVE: KaplanMeierCurve = {
  times: [0, 6, 7], survival: [1, 0.8, 0.5], ciLow: [1, 0.6, 0.2], ciHigh: [1, 0.9, 0.8],
  atRisk: [6, 6, 4], events: [0, 1, 2], medianSurvival: 7, medianCiLow: 6, medianCiHigh: null, N: 6,
};
const ARM = ["a", "a", "a", "b", "b", "b"];
const OTHER = ["p", "q", "p", "q", "p", "q"];
const sheet = (text: Record<string, string[]>): Dataset => ({
  id: "s1", name: "trial",
  data: {
    time: [1, 2, 3, 4, 5, 6],
    values: [[5, 1], [6, 0], [7, 1], [8, 1], [9, 0], [10, 1]],
    labels: ["weeks", "relapse"], units: ["wk", ""], metadata: { text_columns: text },
  },
});

const session = () => useToolReopen.getState().sessions["km-curve"]!;
const field = (name: string) => screen.getByLabelText(name) as HTMLSelectElement;
const kmResult = () => useApp.getState().analysisResults.find((r) => r.producer.id === "km-curve")!;
const setSheet = (text: Record<string, string[]>) => act(() => useApp.setState({ datasets: [sheet(text)] }));

async function commitGroupedByArm(): Promise<void> {
  runMock.mockResolvedValue({ id: "kaplan-meier", data: { groups: [{ label: "a", curve: CURVE }, { label: "b", curve: CURVE }] } });
  render(<StatsTestsPanel />);
  const select = field("Test");
  fireEvent.change(select, { target: { value: Array.from(select.options).find((o) => /Kaplan-Meier/.test(o.text))!.value } });
  fireEvent.change(field("Time"), { target: { value: "0" } });
  fireEvent.change(field("Event (0/1)"), { target: { value: "1" } });
  fireEvent.click(screen.getByLabelText("One curve per group"));
  const arm = Array.from(field("Group by").options).find((o) => o.text === "arm")!;
  fireEvent.change(field("Group by"), { target: { value: arm.value } });
  fireEvent.click(screen.getByRole("button", { name: "Run test" }));
  await screen.findByRole("button", { name: "Add curve as worksheet" });
  fireEvent.click(screen.getByRole("button", { name: "Add curve as worksheet" }));
  cleanup();
  useStatsTestsStore.setState({ open: false, request: null });
}

beforeEach(() => {
  vi.clearAllMocks();
  useToolReopen.setState({ sessions: {} });
  useStatsTestsStore.setState({ open: false, request: null });
  useApp.setState({
    datasets: [sheet({ arm: ARM })], activeId: "s1", status: "", analysisResults: [], staleDatasets: [], history: [], future: [],
    recalcMode: "manual", macroRecording: false, macroSteps: [],
  });
});

describe("Open in Statistical tests: a Kaplan-Meier curve grouped by a text column", () => {
  it("records the column by name and reopens on exactly that grouping", async () => {
    await commitGroupedByArm();
    const picks = (kmResult().parameters!["reopen"] as { extra: { picks: { index: number; label: string }[] } }).extra.picks;
    expect(picks.map((p) => p.label)).toEqual(["weeks", "relapse", "arm"]);
    act(() => { expect(openCommittedResultInTool(kmResult().id)).toBe(true); });
    render(<StatsTestsPanel />);
    expect(session().seed).not.toBeNull();
    expect(session().mode).toBe("replace");
    expect(field("Group by").selectedOptions[0]!.text).toBe("arm");
    expect((screen.getByLabelText("One curve per group") as HTMLInputElement).checked).toBe(true);
  });

  it.each([
    ["moved behind another text column", { aaa: OTHER, arm: ARM }, "arm"],
    ["a case-insensitive unique match", { aaa: OTHER, ARM }, "ARM"],
    ["an exact name beside a case-insensitive twin", { aaa: OTHER, arm: ARM, ARM: OTHER }, "arm"],
  ])("a text column that moved (%s) is found again by its name", async (_name, text, shown) => {
    await commitGroupedByArm();
    setSheet(text);
    act(() => { expect(openCommittedResultInTool(kmResult().id)).toBe(true); });
    render(<StatsTestsPanel />);
    expect(session().seed).not.toBeNull();
    expect(session().notice ?? "").not.toContain("without this result's settings");
    expect(field("Group by").selectedOptions[0]!.text).toBe(shown);
    expect((screen.getByLabelText("One curve per group") as HTMLInputElement).checked).toBe(true);
  });

  it.each([
    ["renamed", { team: ARM }],
    ["gone", {}],
    ["ambiguous (two case-insensitive matches, no exact one)", { ARM, Arm: ARM }],
  ])("a text column that is %s is not guessed: no settings, the reason shown, Replace off", async (_name, text) => {
    await commitGroupedByArm();
    setSheet(text);
    act(() => { expect(openCommittedResultInTool(kmResult().id)).toBe(true); });
    expect(session().seed).toBeNull();
    expect(session().notice).toContain("“arm”");
    expect(session().replaceBlocked).toContain("“arm”");
    expect(session().mode).toBe("new");
    expect(useStatsTestsStore.getState().request).toBeNull();
  });
});
