import { beforeEach, describe, expect, it, vi } from "vitest";

import { buildArtifactMenu, deleteArtifactConfirmed, type ArtifactNode } from "./artifactContextActions";
import type { ContextMenuItem } from "../overlays/ContextMenu";
import { createFigureDocument } from "../../lib/figureDocument";
import { buildLibraryHierarchy } from "../../lib/libraryHierarchy";
import { createPageDocument } from "../../lib/pageDocumentActions";
import { defaultPlotView } from "../../lib/plotview";
import { useApp } from "../../store/useApp";

const { runSendEditableFigureToReport } = vi.hoisted(() => ({ runSendEditableFigureToReport: vi.fn() }));
vi.mock("../../lib/sendFigureToReport", () => ({ runSendEditableFigureToReport }));

type ActionItem = Extract<ContextMenuItem, { run: () => void }>;
const action = (items: ContextMenuItem[], label: string): ActionItem =>
  items.find((item): item is ActionItem => "label" in item && item.label === label && "run" in item)!;

beforeEach(() => {
  useApp.setState({ confirmRemove: false, pages: [], reports: [], analysisResults: [], openAnalysisResultId: null, editableFigures: [], figureDocs: [], history: [], status: "" });
  runSendEditableFigureToReport.mockReset();
});

describe("artifact lifecycle context actions — PR E-b2", () => {
  it("duplicates a page through its canonical store action", () => {
    const page = createPageDocument({ id: "p1", name: "Panel", rows: 1, cols: 1 });
    useApp.setState({ pages: [page] });
    const hierarchy = buildLibraryHierarchy({ folders: [], workbooks: [], datasets: [], pages: [page] });
    const node = hierarchy.byKey.get("page:p1") as Extract<ArtifactNode, { kind: "page" }>;

    action(buildArtifactMenu(node), "Duplicate").run();

    expect(useApp.getState().pages.map((item) => item.name)).toEqual(["Panel", "Panel copy"]);
  });

  it("offers no placeholder rows: a report has no Duplicate, nothing has a Properties stub", () => {
    const report = { id: "r1", name: "Fit", datasetId: null, report: { title: "Fit", sections: [] } };
    const hierarchy = buildLibraryHierarchy({ folders: [], workbooks: [], datasets: [], reports: [report] });
    const node = hierarchy.byKey.get("report:r1") as Extract<ArtifactNode, { kind: "report" }>;
    const labels = buildArtifactMenu(node).flatMap((i) => ("label" in i ? [i.label] : []));
    expect(labels).toEqual(["Open", "Show source", "Rename…", "Delete"]);
  });

  it("keeps result duplication explicit and deletes only the catalog record, without asking", async () => {
    const result = {
      version: 1 as const, id: "a1", name: "Smooth result",
      producer: { id: "signal-processing", label: "Signal Processing", version: 1 },
      sources: [], outputs: [], warnings: [], createdAt: "now",
    };
    useApp.setState({ analysisResults: [result], openAnalysisResultId: "a1" });
    const hierarchy = buildLibraryHierarchy({ folders: [], workbooks: [], datasets: [], analysisResults: [result] });
    const node = hierarchy.byKey.get("analysis-result:a1") as Extract<ArtifactNode, { kind: "analysis-result" }>;
    expect(action(buildArtifactMenu(node), "Duplicate").title).toBe("use Rerun as New from the result workspace");

    action(buildArtifactMenu(node), "Delete").run();
    // The delete runs through the lazy analysis-result seam: wait on the state.
    await vi.waitFor(() => expect(useApp.getState().analysisResults).toEqual([]));
    expect(useApp.getState().openAnalysisResultId).toBeNull();
  });

  it("editable-figure deletion names the page panels that will lose their figure", () => {
    const page = createPageDocument({ id: "p1", name: "Summary", rows: 1, cols: 2 });
    const referencing = { ...page, panels: page.panels.map((panel, i) => (i === 0 ? { ...panel, figureId: "fig1" } : panel)) };
    useApp.setState({
      pages: [referencing],
      // A real document: the trash path sizes `data` on delete (#292), so an
      // under-shaped fixture would fail inside the store, not in the assertion.
      editableFigures: [createFigureDocument({ id: "fig1", name: "Moment sweep", datasetId: null, view: defaultPlotView() })],
    });
    const node = {
      key: "editable-figure:fig1", entityId: "fig1", kind: "editable-figure", name: "Moment sweep",
      parentKey: null, depth: 0, children: [],
      source: { datasetIds: [], missingDatasetIds: [], usedPlacementFallback: false },
      entity: { id: "fig1", name: "Moment sweep" },
    } as unknown as Extract<ArtifactNode, { kind: "editable-figure" }>;

    action(buildArtifactMenu(node), "Delete").run();

    expect(useApp.getState().status).toMatch(/Used by "Summary" \(panel .+\); those panels will show as missing\./);
    expect(useApp.getState().editableFigures).toHaveLength(0);
  });

  it("Delete on the keyboard routes through deleteArtifactConfirmed — fail-closed for Origin figures", () => {
    const originNode = {
      key: "origin-figure:o1", entityId: "o1", kind: "origin-figure", name: "Graph1",
      parentKey: null, depth: 0, children: [],
      source: { datasetIds: [], missingDatasetIds: [], usedPlacementFallback: false },
      entity: { id: "o1", datasetId: null },
    } as unknown as ArtifactNode;
    deleteArtifactConfirmed(originNode);
    // A disabled registry action never runs from the key.
    expect(useApp.getState().history).toEqual([]);
  });

  it("fails closed for lifecycle edits on recovered Origin figures", () => {
    const node = {
      key: "origin-figure:o1", entityId: "o1", kind: "origin-figure", name: "Graph1",
      parentKey: null, depth: 0, children: [],
      source: { datasetIds: [], missingDatasetIds: ["missing"], usedPlacementFallback: false },
      entity: { id: "o1", datasetId: null },
    } as unknown as Extract<ArtifactNode, { kind: "origin-figure" }>;
    const items = buildArtifactMenu(node);

    expect(action(items, "Open").disabled).toBe(true);
    // What can never apply to a recovered figure is not listed at all.
    for (const off of ["Rename…", "Duplicate", "Delete"]) expect(items.map((i) => ("label" in i ? i.label : ""))).not.toContain(off);
  });
});

describe("artifact.addToReport — ported from PR #454", () => {
  const editableNode = {
    key: "editable-figure:fig1", entityId: "fig1", kind: "editable-figure", name: "Moment sweep",
    parentKey: null, depth: 0, children: [],
    source: { datasetIds: [], missingDatasetIds: [], usedPlacementFallback: false },
    entity: { id: "fig1", name: "Moment sweep" },
  } as unknown as Extract<ArtifactNode, { kind: "editable-figure" }>;

  it("is available only for canonical editable figures", () => {
    expect(action(buildArtifactMenu(editableNode), "Add to report…")).toBeDefined();

    const report = {
      ...editableNode, key: "report:r1", entityId: "r1", kind: "report", name: "Report",
      entity: { id: "r1", name: "Report" },
    } as unknown as Extract<ArtifactNode, { kind: "report" }>;
    expect(buildArtifactMenu(report).some((i) => "label" in i && i.label === "Add to report…")).toBe(false);
  });

  it("loads lib/sendFigureToReport lazily (runLazy) and runs it against the clicked figure's id", async () => {
    // Wait on STATE the mock itself writes, not on the mock call directly
    // (architecture.test.ts's weak-wait ratchet) — the dynamic `import()`
    // resolves across a real module-load tick, not just a microtask.
    runSendEditableFigureToReport.mockClear().mockImplementation(async (getState: typeof useApp.getState, id: string) => {
      getState().setStatus(`ran for ${id}`);
    });
    action(buildArtifactMenu(editableNode), "Add to report…").run();
    await vi.waitFor(() => expect(useApp.getState().status).toBe("ran for fig1"));
    expect(runSendEditableFigureToReport).toHaveBeenCalledWith(useApp.getState, "fig1");
  });
});

describe("artifact.duplicate for analysis results (result lifecycle row 12)", () => {
  const base = {
    version: 1 as const, name: "Result", warnings: [], createdAt: "now",
    producer: { id: "surface-fit", label: "Surface fit", version: 1 },
    sources: [{ datasetId: "src", role: "input" as const }],
  };
  const nodeFor = (result: typeof base & { id: string } & Record<string, unknown>) => {
    const hierarchy = buildLibraryHierarchy({ folders: [], workbooks: [], datasets: [], analysisResults: [result as never] });
    return hierarchy.byKey.get(`analysis-result:${result.id}`) as Extract<ArtifactNode, { kind: "analysis-result" }>;
  };

  it("duplicates a linked result and its output through the workspace's own action", async () => {
    const output = { id: "out", name: "Out", data: { time: [0], values: [[1]], labels: ["Y"], units: [""], metadata: {} } };
    const result = { ...base, id: "lk", outputs: [{ datasetId: "out", role: "linked-worksheet" as const }] };
    useApp.setState({ datasets: [output as never], analysisResults: [result as never] });
    const duplicate = action(buildArtifactMenu(nodeFor(result)), "Duplicate");
    expect(duplicate.disabled).toBeFalsy();
    duplicate.run();
    await vi.waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(2));
    expect(useApp.getState().datasets.map((d) => d.name)).toEqual(["Out", "Out (copy)"]);
  });

  it("duplicates a snapshot result with saved tables", async () => {
    const result = { ...base, id: "sn", producer: { id: "statistical-test", label: "Test", version: 1 }, sources: [], outputs: [], tables: [{ title: "t", columns: ["p"], rows: [[0.2]] }] };
    useApp.setState({ datasets: [], analysisResults: [result as never] });
    action(buildArtifactMenu(nodeFor(result)), "Duplicate").run();
    await vi.waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(2));
  });

  it("fails closed with a named reason: missing output, fit record", () => {
    const missing = { ...base, id: "mo", outputs: [{ datasetId: "gone", role: "linked-worksheet" as const }] };
    useApp.setState({ datasets: [], analysisResults: [missing as never] });
    const a = action(buildArtifactMenu(nodeFor(missing)), "Duplicate");
    expect(a.disabled).toBe(true);
    expect(a.title).toBe("its output worksheet is missing");
    const fit = { ...base, id: "ft", outputs: [], settingsRef: { datasetId: "src", field: "fitSpec" } };
    const b = action(buildArtifactMenu(nodeFor(fit as never)), "Duplicate");
    expect(b.disabled).toBe(true);
    expect(b.title).toMatch(/source worksheet/);
  });
});
