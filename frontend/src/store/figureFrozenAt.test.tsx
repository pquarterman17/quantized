// A frozen figure says WHEN it was frozen (#1222's Not done). Stamped where the freeze happens, shown beside the frozen
// state in the Library, persisted in the .dwk, and never invented for a figure frozen before the date was recorded.
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import EditableFiguresSection from "../components/Library/EditableFiguresSection";
import type { AnalysisResult } from "../lib/analysisResult";
import { createFigureDocument } from "../lib/figureDocument";
import { sanitizeFigureDocument } from "../lib/figureDocumentSanitize";
import { frozenFigureNote, frozenRangeNote } from "../lib/figureRangeFrozen";
import { defaultPlotView } from "../lib/plotview";
import { statisticalResultFigureDrafts } from "../lib/statisticalResultFigures";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { featuresV034WouldDrop } from "../lib/workspaceForwardCompat";
import { createAnalysisStatisticalFigure } from "./analysisStatisticalFigureActions";
import { useApp } from "./useApp";

const result = (): AnalysisResult => ({
  version: 1, id: "dist-1", name: "Saved distribution",
  producer: { id: "distribution-analysis", label: "Distribution", version: 1 },
  sources: [{ datasetId: "gone", role: "input" }], outputs: [], scalarValues: { Column: "Signal" },
  tables: [{ title: "Histogram", columns: ["bin left", "center", "bin right", "count"], rows: [[0, 1, 2, 4], [2, 3, 4, 2]] }],
  warnings: [], createdAt: "2026-10-11T00:00:00.000Z", sourceFingerprint: "fp",
});
const st = () => useApp.getState();
const freeze = () => {
  const draft = statisticalResultFigureDrafts(st().analysisResults[0])[0];
  expect(createAnalysisStatisticalFigure("dist-1", draft)).toBeTruthy();
  return st().editableFigures[0]!;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-28T09:30:00.000Z"));
  useApp.setState({ datasets: [], analysisResults: [result()], editableFigures: [], plotWindows: [], focusedWindowId: null, history: [], future: [], status: "" });
});
afterEach(() => vi.useRealTimers());

describe("freeze date", () => {
  it("is stamped when the figure is frozen and shown in the Library row", () => {
    const doc = freeze();
    expect(doc.data.frozenAt).toBe("2026-11-28T09:30:00.000Z");
    expect(frozenFigureNote(doc)).toBe("frozen on 2026-11-28");
    render(<EditableFiguresSection />);
    expect(screen.getByText(/frozen on 2026-11-28/)).toBeTruthy();
  });

  it("survives the .dwk without gating the file (v0.45.0 drops it: safe-drop, the snapshot itself survives)", () => {
    const doc = freeze();
    const text = serializeWorkspace({ ...st() });
    const saved = JSON.parse(text) as { version: number; editableFigures: { data: { frozenAt?: string } }[] };
    expect(saved.editableFigures[0].data.frozenAt).toBe("2026-11-28T09:30:00.000Z");
    expect(featuresV034WouldDrop(saved)).toEqual([]);
    const back = parseWorkspace(text, { width: 1600, height: 900 });
    expect(back.editableFigures?.[0].data.frozenAt).toBe(doc.data.frozenAt);
  });

  it("is never invented: a figure without a date, or with an unreadable one, shows none", () => {
    const base = freeze();
    const undated = { ...base, data: { mode: "frozen" as const, snapshot: base.data.snapshot } };
    expect(frozenFigureNote(undated)).toBeNull();
    const bad = sanitizeFigureDocument({ ...undated, data: { ...undated.data, frozenAt: "not a date" } });
    expect(bad && frozenFigureNote(bad)).toBeNull(); // whatever a file holds, an unreadable date is never shown
    expect(frozenFigureNote({ ...base, data: { mode: "live" } })).toBeNull(); // a live figure is never "frozen on"
  });

  it("joins the named-range wording, and an undated range figure keeps the old text", () => {
    const base = freeze();
    const view = { ...defaultPlotView(), rowRange: { from: 2, to: 5, named: "r1", namedAs: "Base" } };
    const dated = createFigureDocument({ id: "f", name: "F", datasetId: null, view, data: { mode: "frozen", snapshot: base.data.snapshot!, frozenAt: "2026-11-28T09:30:00.000Z" } });
    const undated = createFigureDocument({ id: "g", name: "G", datasetId: null, view, data: { mode: "frozen", snapshot: base.data.snapshot! } });
    expect(frozenRangeNote(dated)).toBe("rows frozen from range Base on 2026-11-28");
    expect(frozenRangeNote(undated)).toBe("rows frozen from range Base");
  });
});
