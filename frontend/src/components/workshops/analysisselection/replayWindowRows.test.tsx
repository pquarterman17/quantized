// Replaying an X-window output refuses only when the window's OWN rows changed (owner decision 2026-12-01; pass 29 U1, C1,
// C2, U2). One predicate (`planRecordedXRange`) serves "Go to source rows" and "Open in tool", so an exclusion, Data Filter
// change or edit OUTSIDE the window keeps both enabled, and one INSIDE it disables both with the same true reason. Everything
// runs through the real store, the Time series window and the result dialog; the statsmodels numbers behind the reopened run
// are pinned by outputReopen.test.tsx. A result saved before the rows were recorded keeps the stricter whole-view rule.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AnalysisResult } from "../../../lib/analysisResult";
import { recordedRowsCurrent } from "../../../lib/recordedRangeNav";
import { X_RANGE_ROWS_PARAM, xWindowRowsFingerprint } from "../../../lib/recordedXWindowRows";
import { planRecordedXRows } from "../../../lib/recordedXRangeReplay";
import type { Dataset } from "../../../lib/types";
import { parseWorkspace, serializeWorkspace } from "../../../lib/workspace";
import { useAnalysisExtras } from "../../../store/analysisExtras";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useToolReopen } from "../../../store/toolReopen";
import { useApp } from "../../../store/useApp";
import AnalysisResultPanel from "../analysisresults/AnalysisResultPanel";
import RecordedXRangeLine from "../analysisresults/RecordedXRangeLine";
import ReopenInToolButton from "../analysisresults/ReopenInToolButton";
import TimeSeriesPanel from "../timeseries/TimeSeriesPanel";

const api = vi.hoisted(() => ({ tsCorrelogram: vi.fn() }));
vi.mock("../../../lib/api/timeseries", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../../lib/api/timeseries")>()), ...api }));
vi.mock("../SmallUPlot", () => ({ default: ({ label }: { label: string }) => <div data-testid="plot">{label}</div> }));
vi.mock("../../overlays/ToolWindow", () => ({
  default: ({ title, children }: { title: string; children: React.ReactNode }) => <section aria-label={title}>{children}</section>,
}));
class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const N = 40;
const LO = 10;
const WINDOW_ROWS = Array.from({ length: N - LO }, (_, i) => LO + i);
// Channel 0 is the series, channel 1 the row number (a Data Filter on it drops whole rows by position).
const SHEET: Dataset = {
  id: "d1", name: "log.csv",
  data: { time: Array.from({ length: N }, (_, i) => i), values: Array.from({ length: N }, (_, i) => [Math.sin(i / 3), i]), labels: ["val", "g"], units: ["", ""], metadata: { x_column_name: "t" } },
};
const correlogram = (n: number) => ({
  dt: 1, irregular: false, n, alpha: 0.05, lags: [0, 1, 2, 3, 4, 5], acf: [1, 0.5, 0.2, 0.1, 0, 0], pacf: [1, 0.5, 0, 0, 0, 0], white_noise_band: 0.3,
  acf_bartlett_band: [null, 0.3, 0.3, 0.3, 0.3, 0.3], pacf_band: 0.3, ljung_box: [{ lag: 5, q: 12.5, df: 5, p: 0.03 }],
});
const source = (): Dataset => useApp.getState().datasets.find((d) => d.id === "d1")!;
const rowsFilter = (min: number) => useApp.getState().setDatasetFilter("d1", [{ col: 1, kind: "range", min }]);
const editRow = (row: number) => useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, data: { ...d.data, values: d.data.values.map((r, i) => (i === row ? [9, r[1]!] : r)) } })) }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useToolReopen.setState({ sessions: {} });
  useAnalysisExtras.setState({ open: [] });
  useApp.setState({
    datasets: [SHEET], activeId: "d1", selection: null, status: "", reports: [], analysisResults: [], history: [], future: [], staleDatasets: [], staleFits: [],
    xKey: null, exchangeXY: false, recalcMode: "manual", openAnalysisResultId: null,
  });
  api.tsCorrelogram.mockImplementation(async (body: { y: number[] }) => correlogram(body.y.length));
});

async function saved(): Promise<AnalysisResult> {
  const view = render(<TimeSeriesPanel />);
  const header = await screen.findByTestId("time-series-range");
  if (header.getAttribute("aria-expanded") !== "true") fireEvent.click(header);
  fireEvent.change(screen.getByLabelText("X from"), { target: { value: String(LO) } });
  fireEvent.change(screen.getByLabelText("X to"), { target: { value: String(N - 1) } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Run" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Run" }));
  await screen.findByText("lag 5");
  const add = await screen.findByRole("button", { name: "Add as worksheet" });
  await waitFor(() => expect(add).toBeEnabled());
  fireEvent.click(add);
  await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
  view.unmount();
  return useApp.getState().analysisResults[0]!;
}

/** What the result dialog offers: the line's "Go to source rows" and the toolbar's "Open in Time series", plus the tool they open. */
function Dialog({ result }: { result: AnalysisResult }) {
  const extras = useAnalysisExtras((s) => s.open);
  return (
    <>
      <RecordedXRangeLine result={result} />
      <ReopenInToolButton result={result} disabled={false} />
      {extras.includes("time-series") && <TimeSeriesPanel />}
    </>
  );
}
const goButton = () => screen.getByRole("button", { name: "Go to source rows" });
const openButton = () => screen.getByRole("button", { name: "Open in Time series" });

/** Both actions are disabled, with ONE reason, and nothing is selected or opened. */
function expectBothRefused(reason: string): void {
  expect(goButton()).toBeDisabled();
  expect(openButton()).toBeDisabled();
  expect(goButton().getAttribute("title")).toContain(reason);
  expect(openButton().getAttribute("title")).toBe(goButton().getAttribute("title"));
  fireEvent.click(goButton());
  fireEvent.click(openButton());
  expect(useApp.getState().selection).toBeNull();
  expect(useAnalysisExtras.getState().open).not.toContain("time-series");
}

describe("outside the window: both actions stay enabled and replay on exactly the window's rows", () => {
  const OWN_ROWS = "are not the ones this result read";

  it("records the window's rows with the result, and the record survives a .dwk round trip", async () => {
    const result = await saved();
    const recorded = result.parameters?.[X_RANGE_ROWS_PARAM];
    expect(typeof recorded).toBe("string");
    expect(recorded).toBe(xWindowRowsFingerprint(source(), { lo: LO, hi: N - 1 }));
    const { datasets, analysisResults } = useApp.getState();
    const back = parseWorkspace(serializeWorkspace({ datasets, analysisResults }), { width: 1200, height: 800 });
    expect(back.analysisResults!.find((r) => r.id === result.id)!.parameters?.[X_RANGE_ROWS_PARAM]).toBe(recorded);
  });

  it("a Data Filter that removes only rows outside the window (pass 29 U1)", async () => {
    const result = await saved();
    rowsFilter(5); // drops rows 0 to 4 only
    render(<Dialog result={result} />);
    expect(goButton()).toBeEnabled();
    expect(openButton()).toBeEnabled();
    fireEvent.click(goButton());
    await waitFor(() => expect(useApp.getState().selection?.rows).toEqual(WINDOW_ROWS));
    fireEvent.click(openButton());
    await screen.findByTestId("time-series-range");
    api.tsCorrelogram.mockClear();
    await waitFor(() => expect(screen.getByRole("button", { name: "Run" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await screen.findByText("lag 5");
    expect(api.tsCorrelogram.mock.calls.at(-1)![0]).toMatchObject({ y: WINDOW_ROWS.map((i) => Math.sin(i / 3)), x: WINDOW_ROWS });
  });

  it("an exclusion, then an un-exclusion, of a row outside the window", async () => {
    const result = await saved();
    useApp.getState().toggleRowExcluded("d1", 2);
    const view = render(<Dialog result={result} />);
    expect(goButton()).toBeEnabled();
    expect(openButton()).toBeEnabled();
    view.unmount();
    useApp.getState().toggleRowExcluded("d1", 2);
    render(<Dialog result={result} />);
    expect(goButton()).toBeEnabled();
    expect(openButton()).toBeEnabled();
  });

  it("an edit to a value outside the window", async () => {
    const result = await saved();
    editRow(2);
    render(<Dialog result={result} />);
    expect(goButton()).toBeEnabled();
    expect(openButton()).toBeEnabled();
  });

  it("an exclusion, a filter, an edit INSIDE the window still refuse both actions with the one true reason", async () => {
    const result = await saved();
    const changes: (() => void)[] = [
      () => useApp.getState().toggleRowExcluded("d1", 15),
      () => rowsFilter(12), // drops rows 10 and 11, inside
      () => editRow(20),
    ];
    for (const change of changes) {
      useApp.setState({ datasets: [SHEET], selection: null });
      change();
      const sheets = useApp.getState().datasets;
      expect(planRecordedXRows(result, sheets, recordedRowsCurrent(result, sheets))).toMatchObject({ ok: false, reason: expect.stringContaining(OWN_ROWS) });
      const view = render(<Dialog result={result} />);
      expectBothRefused(OWN_ROWS);
      view.unmount();
    }
  });

  it("an un-exclusion INSIDE the window refuses too", async () => {
    useApp.setState({ datasets: [{ ...SHEET, excludedRows: [15] }] });
    const result = await saved();
    expect(source().excludedRows).toEqual([15]);
    useApp.getState().toggleRowExcluded("d1", 15);
    render(<Dialog result={result} />);
    expectBothRefused(OWN_ROWS);
  });

  it("a result saved before the rows were recorded keeps the stricter whole-view rule", async () => {
    const result = await saved();
    const parameters = { ...result.parameters };
    delete parameters[X_RANGE_ROWS_PARAM];
    useApp.getState().toggleRowExcluded("d1", 2); // outside the window
    render(<Dialog result={{ ...result, parameters }} />);
    expectBothRefused("exclusions, Data Filter");
  });
});

describe("one freshness state in the result dialog (pass 29 C2)", () => {
  const status = () => document.querySelector(".qz-analysis-status")!.textContent;
  const tabs = () => screen.getByRole("tablist").textContent;

  it("Mask row then Unmask all rows: the badge, Diagnostics and both actions agree it is current again", async () => {
    const result = await saved();
    useApp.setState({ openAnalysisResultId: result.id });
    render(<AnalysisResultPanel />);
    expect(status()).toBe("Current");
    expect(tabs()).not.toContain("Diagnostics (");
    // Mask a row inside the window: out of date, with the diagnostic, and both actions refuse.
    useApp.getState().toggleRowExcluded("d1", 15);
    await waitFor(() => expect(status()).toBe("Out of date"));
    expect(tabs()).toContain("Diagnostics (1)");
    expect(goButton()).toBeDisabled();
    expect(openButton()).toBeDisabled();
    // Unmask all rows: the source is as it was computed on, so nothing disagrees.
    useApp.getState().clearRowExclusions("d1");
    await waitFor(() => expect(status()).toBe("Current"));
    expect(tabs()).not.toContain("Diagnostics (");
    expect(goButton()).toBeEnabled();
    expect(openButton()).toBeEnabled();
  });

  it("a change OUTSIDE the window reads Current (the output reads only its window), INSIDE reads Out of date, like the replay", async () => {
    const result = await saved();
    const mark = { staleDatasets: [result.outputs[0]!.datasetId] }; // the recalc engine's mark for any source change
    useApp.setState({ openAnalysisResultId: result.id });
    render(<AnalysisResultPanel />);
    for (const outside of [() => useApp.getState().toggleRowExcluded("d1", 2), () => rowsFilter(5), () => editRow(2)]) {
      useApp.setState((st) => ({ datasets: st.datasets.map((d) => (d.id === "d1" ? SHEET : d)), ...mark }));
      outside();
      useApp.setState(mark);
      await waitFor(() => expect(status()).toBe("Current"));
      expect(tabs()).not.toContain("Diagnostics (");
      expect(goButton()).toBeEnabled();
      expect(openButton()).toBeEnabled();
    }
    // A saved file reopened with the persisted stale flag reads the same way.
    useApp.setState((st) => ({ datasets: st.datasets.map((d) => (d.id === "d1" ? SHEET : d)), ...mark, analysisResults: [{ ...result, stale: true }] }));
    editRow(2);
    await waitFor(() => expect(status()).toBe("Current"));
    for (const inside of [() => useApp.getState().toggleRowExcluded("d1", 15), () => rowsFilter(12), () => editRow(20)]) {
      useApp.setState((st) => ({ datasets: st.datasets.map((d) => (d.id === "d1" ? SHEET : d)), analysisResults: [result], ...mark }));
      inside();
      useApp.setState(mark);
      await waitFor(() => expect(status()).toBe("Out of date"));
      expect(tabs()).toContain("Diagnostics (1)");
      expect(goButton()).toBeDisabled();
      expect(openButton()).toBeDisabled();
    }
  });

  it("a source that really changed stays Out of date", async () => {
    const result = await saved();
    useApp.setState({ openAnalysisResultId: result.id });
    render(<AnalysisResultPanel />);
    editRow(20); // inside the window
    useApp.setState({ staleDatasets: [result.outputs[0]!.datasetId] }); // the recalc engine's mark for an edited source
    await waitFor(() => expect(status()).toBe("Out of date"));
    expect(tabs()).toContain("Diagnostics (1)");
  });
});

describe("Time series: a disabled Add as worksheet says why (pass 29 U2)", () => {
  it("a refused first run explains the grey button, and ticking the box then running enables it", async () => {
    api.tsCorrelogram.mockRejectedValueOnce(new Error("the time axis is not evenly spaced: tick allow uneven spacing"));
    render(<TimeSeriesPanel />);
    const add = screen.getByRole("button", { name: "Add as worksheet" });
    expect(add).toBeDisabled();
    expect(screen.getByTestId("add-disabled-reason")).toHaveTextContent("Run first");
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("not evenly spaced");
    const reason = screen.getByTestId("add-disabled-reason");
    expect(reason).toHaveTextContent(/last run was refused.*allow uneven spacing/);
    expect(add.getAttribute("title")).toBe(reason.textContent);
    fireEvent.click(screen.getByRole("checkbox", { name: /allow uneven spacing/i }));
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await screen.findByText("lag 5");
    await waitFor(() => expect(add).toBeEnabled());
    expect(screen.queryByTestId("add-disabled-reason")).toBeNull();
  });
});

describe("the window's rows fingerprint", () => {
  const range = { lo: LO, hi: N - 1 };
  const edited = (row: number): Dataset => ({ ...SHEET, data: { ...SHEET.data, values: SHEET.data.values.map((r, i) => (i === row ? [9, r[1]!] : r)) } });

  it("moves with a value, an exclusion or a filter inside the window and with nothing outside it", () => {
    const base = xWindowRowsFingerprint(SHEET, range);
    expect(xWindowRowsFingerprint(edited(2), range)).toBe(base);
    expect(xWindowRowsFingerprint({ ...SHEET, excludedRows: [2] }, range)).toBe(base);
    expect(xWindowRowsFingerprint({ ...SHEET, filter: [{ col: 1, kind: "range", min: 5 }] }, range)).toBe(base);
    expect(xWindowRowsFingerprint(edited(20), range)).not.toBe(base);
    expect(xWindowRowsFingerprint({ ...SHEET, excludedRows: [20] }, range)).not.toBe(base);
    expect(xWindowRowsFingerprint({ ...SHEET, filter: [{ col: 1, kind: "range", min: 12 }] }, range)).not.toBe(base);
    expect(xWindowRowsFingerprint(SHEET, { lo: LO, hi: N - 2 })).not.toBe(base);
  });

  it("moves with the meaning of the columns", () => {
    expect(xWindowRowsFingerprint({ ...SHEET, data: { ...SHEET.data, labels: ["val", "h"] } }, range)).not.toBe(xWindowRowsFingerprint(SHEET, range));
  });
});
