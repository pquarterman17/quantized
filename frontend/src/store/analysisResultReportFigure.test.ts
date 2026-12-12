// "Add to report" for a saved one-way (Fit Y by X group means) chart (audit 2.4): one block with the result's
// identity, revision, recorded settings and group labels; one undo step; kept through save/reopen; refused
// (nothing added) when the saved result changed or went stale while the dialog was open.

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AnalysisResult } from "../lib/analysisResult";
import { analysisDataFingerprint } from "../lib/analysisResultFreshness";
import type { ReportFigureBlock } from "../lib/report";
import { NEW_REPORT } from "../lib/sendFigureToReport";
import { statisticalResultFigureDrafts } from "../lib/statisticalResultFigures";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { sendAnalysisResultFigureToReport } from "./analysisResultReportFigure";
import { useApp } from "./useApp";

const { ask } = vi.hoisted(() => ({ ask: vi.fn() }));
vi.mock("./paramDialog", () => ({ askParams: ask }));

const SOURCE = {
  id: "source-1", name: "growth.csv",
  data: { time: [0, 1, 2, 3], values: [[0, 10], [1, 12], [0, 20], [1, 22]], labels: ["Treatment", "Response"], units: ["", "mV"], metadata: {} },
};
const result = (over: Partial<AnalysisResult> = {}): AnalysisResult => ({
  version: 1, id: "res-1", name: "Response by treatment", producer: { id: "fit-y-by-x", label: "Fit Y by X", version: 1 },
  sources: [{ datasetId: "source-1", role: "input" }], outputs: [],
  tables: [{ title: "Group summaries", columns: ["level", "group", "N", "mean", "sd"], rows: [["All", "Control", 3, 10, 2], ["All", "Dosed", 3, 20, 4]] }],
  parameters: { mode: "oneway", recipe: { xCol: 0, yCol: 1, byCol: null }, rowRange: { from: 0, to: 3, rows: 4 } },
  scalarValues: { "X column": "Treatment", "Y column": "Response" },
  selection: { datasetId: "source-1", channels: [{ index: 0, label: "Treatment", unit: "" }, { index: 1, label: "Response", unit: "mV" }] },
  warnings: [], createdAt: "2026-12-12T00:00:00.000Z", sourceFingerprint: analysisDataFingerprint(SOURCE), ...over,
});
const answer = (over: Record<string, unknown> = {}) => ({ target: NEW_REPORT, newReportName: "Growth", caption: "", fmt: "svg", style: "default", ...over });
const blocks = () => useApp.getState().reports.flatMap((r) => r.report.sections.flatMap((x) => x.blocks)).filter((b): b is ReportFigureBlock => b.type === "figure");

beforeEach(() => {
  vi.clearAllMocks();
  ask.mockResolvedValue(answer());
  useApp.setState({ datasets: [SOURCE], activeId: "source-1", analysisResults: [result()], reports: [], history: [], future: [], staleDatasets: [], staleFits: [] } as never);
});
const draft = () => statisticalResultFigureDrafts(useApp.getState().analysisResults[0])[0];

describe("sendAnalysisResultFigureToReport", () => {
  it("adds one block that keeps the group labels, error bars and recorded settings", async () => {
    expect(draft().data.cat_levels).toEqual({ 0: ["Control", "Dosed"] });
    expect(await sendAnalysisResultFigureToReport("res-1", draft())).toBe(true);
    const [block, ...rest] = blocks();
    expect(rest).toHaveLength(0);
    expect(block.caption).toMatch(/^Snapshot of Response by group/);
    expect(block.source).toMatchObject({ kind: "analysis-result", id: "res-1", datasetId: "source-1", figureKey: draft().key, mode: "snapshot" });
    expect(block.source!.revision).toMatch(/^[0-9a-f]{8}$/);
    expect(block.source!.settings).toMatchObject({ groupLabels: ["Control", "Dosed"], rowRange: { from: 0, to: 3 }, errorBars: true, mark: "bar", method: expect.any(String) });
    const spec = block.spec as { dataset: { cat_levels?: Record<string, string[]>; labels: string[] }; y_label?: string };
    expect(spec.dataset.cat_levels).toEqual({ 0: ["Control", "Dosed"] });
    expect(JSON.stringify(spec)).toContain("Response (mV)");
    // the frozen export cannot read levels or the mark itself: the block carries them explicitly
    expect(block.spec).toMatchObject({ x_cat: { values: [0, 1], labels: ["Control", "Dosed"] }, series_styles: [{ bars: true }] });
    expect(useApp.getState().reports[0].report.source_refs).toEqual(expect.arrayContaining([{ kind: "analysis-result", id: "res-1", name: "Response by treatment" }]));
  });

  it("is one undo step and survives save and reopen", async () => {
    await sendAnalysisResultFigureToReport("res-1", draft());
    const reopened = parseWorkspace(serializeWorkspace({ datasets: [], reports: useApp.getState().reports })).reports;
    const back = reopened[0].report.sections[0].blocks[0] as ReportFigureBlock;
    expect(back.source).toEqual(blocks()[0].source);
    expect((back.spec as { dataset: { cat_levels: unknown } }).dataset.cat_levels).toEqual({ 0: ["Control", "Dosed"] });
    useApp.getState().undo();
    expect(useApp.getState().reports).toHaveLength(0);
  });

  it("refuses, adding nothing, when the saved result changed while the dialog was open", async () => {
    const d = draft();
    ask.mockImplementationOnce(async () => {
      const edited = result({ tables: [{ ...result().tables![0], rows: [["All", "Control", 3, 11, 2], ["All", "Dosed", 3, 20, 4]] }] });
      useApp.setState({ analysisResults: [edited] } as never);
      return answer();
    });
    expect(await sendAnalysisResultFigureToReport("res-1", d)).toBe(false);
    expect(blocks()).toHaveLength(0);
    expect(useApp.getState().status).toMatch(/changed while the dialog was open/);
  });

  it("refuses when the result is removed during the dialog or the source went stale", async () => {
    const d = draft();
    ask.mockImplementationOnce(async () => { useApp.setState({ analysisResults: [] } as never); return answer(); });
    expect(await sendAnalysisResultFigureToReport("res-1", d)).toBe(false);
    useApp.setState({ analysisResults: [result({ stale: true })] } as never);
    expect(await sendAnalysisResultFigureToReport("res-1", d)).toBe(false);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(blocks()).toHaveLength(0);
  });
});
