// Pass 16 U-a: a text-cell edit marks the fit AND the linked output, and the
// marks survive a .dwk round trip. There is no worksheet text-cell editor, so the
// edit is made the way store/cellEditRun.ts makes its edits (record history,
// replace the sheet's `data`); the watcher is what notices it.

import { readFileSync } from "node:fs";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../components/overlays/ToolWindow", () => ({
  default: ({ title, children }: { title: string; children: React.ReactNode }) => <section aria-label={title}>{children}</section>,
}));

import AnalysisResultPanel from "../components/workshops/analysisresults/AnalysisResultPanel";
import type { AnalysisResult } from "../lib/analysisResult";
import { committedOutputResult } from "../lib/committedOutput";
import { dataFingerprint } from "../lib/dataFingerprint";
import { fitAnalysisResult } from "../lib/fitAnalysisResultLive";
import type { Dataset, FitSpec } from "../lib/types";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { installTextEditWatch, textEditedIds } from "./textEditWatch";
import { useApp } from "./useApp";

const mk = (id: string, cells: string[] | null, extra: Partial<Dataset> = {}): Dataset => ({
  id, name: id,
  data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["v"], units: [""], metadata: cells ? { text_columns: { grp: cells } } : {} },
  ...extra,
});
const spec = { model: "linear", params: [1, 0], fittedAt: "2026-11-28T00:00:00Z", yKey: 0 } as unknown as FitSpec;
const out = mk("out", null);
const g0 = (): Dataset => ({ ...mk("g", ["a", "a", "b"]), fitSpec: spec });
const linked = (src: Dataset, over: Partial<AnalysisResult> = {}): AnalysisResult => ({
  ...committedOutputResult({ id: "lnk", producer: { id: "p", label: "P", version: 1 }, source: src, output: out, key: "k", settings: {} }), ...over,
});

let dispose: () => void;
function setState(datasets: Dataset[], results: AnalysisResult[], recalcMode: "manual" | "off" | "auto" = "manual"): void {
  useApp.setState({ datasets, analysisResults: results, staleDatasets: [], staleFits: [], history: [], future: [], recalcMode });
}
/** One text cell changes; nothing numeric does, and nothing calls touchDataset. */
function editText(id: string, row: number, text: string): void {
  useApp.getState().recordHistory("text edit");
  useApp.setState((s) => ({
    datasets: s.datasets.map((d) => {
      if (d.id !== id) return d;
      const cells = [...(d.data.metadata!["text_columns"] as Record<string, string[]>)["grp"]!];
      cells[row] = text;
      return { ...d, data: { ...d.data, metadata: { ...d.data.metadata, text_columns: { grp: cells } } } };
    }),
  }));
}
const reload = (): void => useApp.getState().loadWorkspace(parseWorkspace(serializeWorkspace({ ...useApp.getState() })));

beforeEach(() => { dispose = installTextEditWatch(); setState([], []); });
afterEach(() => dispose());

describe("a live text-cell edit", () => {
  it("marks the fit and the linked output stale, in manual mode", () => {
    const g = g0();
    setState([g, out], [fitAnalysisResult(g, spec), linked(g)]);
    act(() => editText("g", 2, "a"));
    expect(useApp.getState().staleFits).toEqual(["g"]);
    expect(useApp.getState().staleDatasets).toContain("out");
  });

  it("the linked output's result window reads Out of date", () => {
    const g = g0();
    setState([g, out], [fitAnalysisResult(g, spec), linked(g)]);
    useApp.setState({ activeId: "g", openAnalysisResultId: "lnk" });
    const { unmount } = render(<AnalysisResultPanel />);
    expect(screen.queryByText("Out of date")).toBeNull();
    act(() => editText("g", 2, "a"));
    expect(screen.getAllByText("Out of date").length).toBeGreaterThan(0);
    unmount();
  });

  it("does nothing when the edit leaves the text as it was", () => {
    const g = g0();
    setState([g, out], [fitAnalysisResult(g, spec), linked(g)]);
    act(() => editText("g", 2, "b"));
    expect(useApp.getState().staleFits).toEqual([]);
    expect(useApp.getState().staleDatasets).toEqual([]);
  });

  it("tracks nothing when recalc is off, like a number", () => {
    const g = g0();
    setState([g, out], [fitAnalysisResult(g, spec), linked(g)], "off");
    act(() => editText("g", 2, "a"));
    expect(useApp.getState().staleFits).toEqual([]);
    expect(useApp.getState().staleDatasets).toEqual([]);
  });
});

describe("through a .dwk round trip", () => {
  it("both outputs stay stale after save and reopen, and after a second save", () => {
    const g = g0();
    setState([g, out], [fitAnalysisResult(g, spec), linked(g)]);
    act(() => editText("g", 2, "a"));
    reload();
    expect(useApp.getState().staleFits).toEqual(["g"]);
    expect(useApp.getState().staleDatasets).toContain("out");
    reload();
    expect(useApp.getState().staleFits).toEqual(["g"]);
    expect(useApp.getState().staleDatasets).toContain("out");
  });

  it("an unedited workspace stays current, and loading is never read as an edit", () => {
    const g = g0();
    setState([g, out], [fitAnalysisResult(g, spec), linked(g)]);
    reload();
    expect(useApp.getState().staleFits).toEqual([]);
    expect(useApp.getState().staleDatasets).toEqual([]);
  });

  it("loading a file whose sheet has other text than the open one does not mark its results", () => {
    const g = g0();
    setState([g, out], [fitAnalysisResult(g, spec), linked(g)]);
    const doc = serializeWorkspace({ ...useApp.getState() });
    act(() => editText("g", 2, "a"));
    useApp.setState({ staleFits: [], staleDatasets: [] });
    useApp.getState().loadWorkspace(parseWorkspace(doc));
    expect(useApp.getState().staleFits).toEqual([]);
    expect(useApp.getState().staleDatasets).toEqual([]);
  });

  it("a legacy numeric-only record stays current on load with the watcher running", () => {
    const g = g0();
    const legacy = dataFingerprint(g.data);
    setState([g, out], [{ ...fitAnalysisResult(g, spec), sourceFingerprint: legacy }, linked(g, { sourceFingerprint: legacy })]);
    reload();
    expect(useApp.getState().staleFits).toEqual([]);
    expect(useApp.getState().staleDatasets).toEqual([]);
  });
});

describe("textEditedIds", () => {
  const a = mk("a", ["x"]);
  const edited = (d: Dataset): Dataset => ({ ...d, data: { ...d.data, metadata: { text_columns: { grp: ["y"] } } } });
  it("lists a sheet whose text changed, not one whose sidecar was only re-created", () => {
    expect(textEditedIds([a], [edited(a)])).toEqual(["a"]);
    expect(textEditedIds([a], [{ ...a, data: { ...a.data, metadata: { text_columns: { grp: ["x"] } } } }])).toEqual([]);
    expect(textEditedIds([a], [a])).toEqual([]);
  });
  it("ignores a new sheet, a derived sheet, a recipe sheet and a numeric-only change", () => {
    expect(textEditedIds([], [a])).toEqual([]);
    expect(textEditedIds([a], [edited({ ...a, derivedFrom: { datasetId: "z" } } as Dataset)])).toEqual([]);
    expect(textEditedIds([a], [edited({ ...a, analysisRecipe: {} } as unknown as Dataset)])).toEqual([]);
    expect(textEditedIds([a], [{ ...a, data: { ...a.data, values: [[9], [9], [9]] } }])).toEqual([]);
  });
  it("sees a text sidecar appear or vanish", () => {
    expect(textEditedIds([mk("a", null)], [mk("a", ["x"])])).toEqual(["a"]);
    expect(textEditedIds([a], [mk("a", null)])).toEqual(["a"]);
  });
});

describe("wiring", () => {
  it("is installed once, and main.tsx loads it after boot", () => {
    expect(installTextEditWatch()).toBe(dispose);
    expect(readFileSync("src/main.tsx", "utf8")).toContain('import("./store/textEditWatch")');
  });
});
