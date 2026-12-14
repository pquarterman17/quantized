// A result chart in the report panel (#1683): the picture kept at "Add to report" shows in the panel (the export still
// draws the spec), a failed preview keeps the placeholder with its reason, a chart whose saved result moved says so, and
// "Go to source" opens the map window / the result, or is disabled with the reason when the source is gone.

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../../../lib/api/reportExport", () => ({ reportExport: vi.fn() }));

import type { AnalysisResult } from "../../../lib/analysisResult";
import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import type { ReportBlock, ReportEntry } from "../../../lib/report";
import { resultRevision } from "../../../lib/resultSnapshotStatus";
import { useApp } from "../../../store/useApp";
import ReportPanel from "./ReportPanel";

const DS = { id: "s", name: "scan", data: { time: [0, 1], values: [[1], [2]], labels: ["Y"], units: [""], metadata: {} } };
const RESULT: AnalysisResult = {
  version: 1, id: "res", name: "Fit Y by X", producer: { id: "fit-y-by-x", label: "Fit Y by X", version: 1 },
  sources: [{ datasetId: "s", role: "input" }], outputs: [], tables: [{ title: "T", columns: ["a"], rows: [["x"]] }],
  warnings: [], createdAt: "2026-12-12T00:00:00Z", sourceFingerprint: analysisDataFingerprint(DS),
};
const chart = (over: Record<string, unknown> = {}, settings: Record<string, unknown> = {}): ReportBlock => ({
  type: "figure", name: "chart", caption: "Group means", spec: { fmt: "svg", dataset: {} },
  image: { mime: "image/png", data: "iVBORw==" },
  source: { kind: "analysis-result", id: "res", name: "Fit Y by X", mode: "snapshot", revision: "00000000", at: "2026-12-12T00:00:00Z", settings: { resultRev: resultRevision(RESULT), ...settings } },
  ...over,
} as ReportBlock);
const open = (...blocks: ReportBlock[]) => {
  const entry: ReportEntry = { id: "rep", name: "R", datasetId: null, report: { title: "R", sections: [{ title: "Figures", blocks }] } };
  useApp.setState({ reports: [entry], openReportId: "rep" });
};

beforeEach(() => {
  useApp.setState({ datasets: [DS], analysisResults: [RESULT], plotWindows: [], openAnalysisResultId: null, history: [], future: [] } as never);
});

describe("a result chart's preview in the report panel", () => {
  it("shows the kept picture instead of the placeholder, and still says the export draws the spec", () => {
    open(chart());
    render(<ReportPanel />);
    expect(screen.getByTestId("report-figure-preview")).toHaveAttribute("src", "data:image/png;base64,iVBORw==");
    expect(screen.queryByTestId("report-figure-placeholder")).toBeNull();
    expect(screen.getByTestId("report-rendered-figure")).toHaveTextContent("Word/PowerPoint embed SVG with a PNG fallback");
    expect(screen.queryByTestId("report-figure-stale")).toBeNull();
  });

  it("keeps the placeholder with the reason when the preview failed", () => {
    open(chart({ image: undefined }, { previewNote: "matplotlib is unavailable" }));
    render(<ReportPanel />);
    expect(screen.getByTestId("report-figure-placeholder")).toHaveTextContent("no preview: matplotlib is unavailable");
  });

  it("reads a block-level reason too (a plain figure that has no recorded source)", () => {
    open({ type: "figure", name: "plain", caption: "c", spec: { fmt: "svg" }, previewNote: "matplotlib is unavailable" });
    render(<ReportPanel />);
    expect(screen.getByTestId("report-figure-placeholder")).toHaveTextContent("no preview: matplotlib is unavailable");
  });

  it("marks the preview out of date when the saved result changes, or is deleted, and fails closed with no record", () => {
    open(chart());
    const { unmount } = render(<ReportPanel />);
    useApp.setState({ analysisResults: [{ ...RESULT, tables: [{ title: "T", columns: ["a"], rows: [["y"]] }] }] } as never);
    return Promise.resolve().then(() => {
      expect(screen.getByTestId("report-figure-stale")).toHaveTextContent(/saved result changed/);
      useApp.setState({ analysisResults: [] } as never);
    }).then(() => {
      expect(screen.getByTestId("report-figure-stale")).toHaveTextContent(/is gone/);
      unmount();
      open(chart({}, { resultRev: undefined }));
      render(<ReportPanel />);
      expect(screen.getByTestId("report-figure-stale")).toHaveTextContent(/Not checked/);
    });
  });
});

describe("Go to source", () => {
  const mapBlock = (id: string, datasetId: string | null = "s"): ReportBlock => ({
    type: "figure", name: "map", image: { mime: "image/png", data: "iVBORw==" },
    source: { kind: "map", id, name: "RSM", datasetId, mode: "snapshot", revision: "1", at: "2026-12-12T00:00:00Z", settings: {} },
  });

  it("focuses the map window of a map block; disabled with the reason once it is closed", async () => {
    const focusWindow = vi.fn();
    useApp.setState({ plotWindows: [{ id: "map-1", kind: "map" }] as never, focusWindow } as never);
    open(mapBlock("map-1"));
    const { unmount } = render(<ReportPanel />);
    await userEvent.click(screen.getByRole("button", { name: "Go to source" }));
    expect(focusWindow).toHaveBeenCalledWith("map-1");
    unmount();
    useApp.setState({ plotWindows: [] } as never);
    render(<ReportPanel />);
    expect(screen.getByRole("button", { name: "Go to source" })).toBeDisabled();
    expect(screen.getByTestId("report-source-reason")).toHaveTextContent(/map window "RSM" was closed/);
  });

  it("opens the saved result of a result chart; disabled when the result is gone", async () => {
    open(chart());
    const { unmount } = render(<ReportPanel />);
    await userEvent.click(screen.getByRole("button", { name: "Go to source" }));
    expect(useApp.getState().openAnalysisResultId).toBe("res");
    unmount();
    useApp.setState({ analysisResults: [] } as never);
    render(<ReportPanel />);
    expect(screen.getByRole("button", { name: "Go to source" })).toBeDisabled();
    expect(screen.getByTestId("report-source-reason")).toHaveTextContent(/no longer exists/);
  });

  it("is absent on a block with no recorded source", () => {
    open({ type: "figure", name: "plain", caption: "c" });
    render(<ReportPanel />);
    expect(screen.queryByRole("button", { name: "Go to source" })).toBeNull();
  });
});
