// S14 fault 7: a result keeps its Library parent (its source's workbook) after the workspace is saved and reopened. The
// output worksheet of a committed result has no workbook live, and gets one of its own on reopen; the result must not follow it.
import { beforeEach, describe, expect, it } from "vitest";

import { analysisDataFingerprint } from "./analysisResultFreshness";
import { buildLibraryHierarchy } from "./libraryHierarchy";
import type { Dataset } from "./types";
import { parseWorkspace } from "./workspace";
import { serializeWorkspace } from "./workspaceSerialize";
import { commitAnalysisOutput } from "../store/analysisOutputCommit";
import { useApp } from "../store/useApp";

const table = { time: [1, 2, 3], values: [[1], [2], [3]], labels: ["y"], units: [""], metadata: {} };
const SRC: Dataset = { id: "src", name: "peaks.csv", workbookId: "wb1", data: table };

const parentOfResult = (h: ReturnType<typeof buildLibraryHierarchy>): string | null =>
  [...h.byKey.values()].find((n) => n.kind === "analysis-result")?.parentKey ?? "none";
const hierarchy = (s: { datasets: readonly Dataset[]; workbooks: never; folders: never; analysisResults: never }) =>
  buildLibraryHierarchy({ datasets: s.datasets, workbooks: s.workbooks, folders: s.folders, analysisResults: s.analysisResults });

beforeEach(() => {
  useApp.setState({ datasets: [SRC], workbooks: [{ id: "wb1", name: "peaks.csv" }], activeId: "src", analysisResults: [], folders: [], history: [], future: [] });
});

describe.each(["peak-batch-integrate", "baseline-subtract", "resample"])("%s output", (producer) => {
  it("keeps its source's workbook as parent live and after save + reopen", () => {
    commitAnalysisOutput({
      producer: { id: producer, label: producer, version: 1 }, sourceId: "src", computedOn: analysisDataFingerprint(SRC), settings: { a: 1 },
      output: () => ({ name: "Integrated y", data: { ...table, labels: ["a"] } }),
    });
    const live = useApp.getState();
    expect(parentOfResult(hierarchy(live as never))).toBe("workbook:wb1");
    const reopened = parseWorkspace(serializeWorkspace({ ...live, plotWindows: live.windowsForSave() } as never));
    expect(reopened.datasets.find((d) => d.name === "Integrated y")?.workbookId).toBeTruthy(); // the output now has a workbook of its own
    expect(parentOfResult(hierarchy(reopened as never))).toBe("workbook:wb1");
  });
});

describe("a result with no source left", () => {
  it("falls back to the workbook of its output", () => {
    const out: Dataset = { id: "o", name: "out", workbookId: "wb2", data: table };
    const result = { id: "r", name: "res", producer: { id: "p", label: "p", version: 1 }, sources: [{ datasetId: "gone", role: "input" }], outputs: [{ datasetId: "o", role: "linked-worksheet" }], createdAt: "", warnings: [] };
    const h = buildLibraryHierarchy({ datasets: [out], workbooks: [{ id: "wb2", name: "w" }], folders: [], analysisResults: [result as never] });
    expect(parentOfResult(h)).toBe("workbook:wb2");
  });
});
