// Bundle diet slice 39: 49 slice actions only lazy chunks call (store/moreActionsRun.ts, ten
// slices) load on demand. For one action of each slice: a call made before the load lands runs
// once it has, in call order and as its own undo step; a warm call is synchronous and returns the
// body's own value; a body that will not load is reported once and changes nothing.
// Its own file because `vi.doMock` must be registered before the first load.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetMoreActionsForTests, warmMoreActions } from "./moreActionsLazy";
import { originApplyDeferred } from "./originApplyDeferred";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";

const sheet = (id: string, name: string, values: number[]) => ({
  id,
  name,
  data: { time: values.map((_, i) => i), values: [values], labels: ["Y"], units: [""], metadata: {} },
});
const dangerToasts = () => useToasts.getState().toasts.filter((t) => t.kind === "danger").map((t) => t.msg);
const labels = () => useApp.getState().history.map((h) => h.label);

beforeEach(async () => {
  await warmMoreActions();
  useToasts.setState({ toasts: [] });
  useApp.setState({
    datasets: [sheet("a", "A", [1, 1, 2, 2])],
    activeId: "a",
    history: [],
    future: [],
    status: "",
    pages: [{ id: "p1", name: "Page", panels: [], createdAt: "t", modifiedAt: "t" }] as never,
    plotRecipes: [{ id: "r1", name: "Recipe" }] as never,
    savedPlotSpecs: [],
    mapViews: {},
  });
  resetMoreActionsForTests();
});

afterEach(async () => {
  vi.doUnmock("./moreActionsRun");
  resetMoreActionsForTests();
  await warmMoreActions(); // leave the slice warm for whatever runs next in this worker
});

/** One action per slice: how to call it, what it leaves behind, and the undo label it records. */
const CASES: { slice: string; call: () => unknown; effect: () => unknown; expected: unknown; label: string }[] = [
  {
    slice: "rowState",
    call: () => useApp.getState().setRowsExcluded("a", [1]),
    effect: () => useApp.getState().datasets[0].excludedRows,
    expected: [1],
    label: "row exclusion",
  },
  {
    slice: "datasetMeta",
    call: () => useApp.getState().addDatasetTag("a", "x"),
    effect: () => useApp.getState().datasets[0].tags,
    expected: ["x"],
    label: "add tag",
  },
  {
    slice: "pageDocuments",
    call: () => useApp.getState().renamePageDocument("p1", "Renamed"),
    effect: () => useApp.getState().pages[0].name,
    expected: "Renamed",
    label: "rename figure page",
  },
  {
    slice: "mapView",
    call: () => useApp.getState().setMapColormap("a", "magma"),
    effect: () => useApp.getState().mapViews.a?.colormap,
    expected: "magma",
    label: 'change map colormap "A"',
  },
  {
    slice: "plotRecipes",
    call: () => useApp.getState().deletePlotRecipe("r1"),
    effect: () => useApp.getState().plotRecipes.length,
    expected: 0,
    label: "Delete Plot Recipe",
  },
  {
    slice: "graphBuilder",
    call: () => useApp.getState().renamePlotSpec("s1", "Renamed"),
    effect: () => useApp.getState().savedPlotSpecs[0]?.name,
    expected: "Renamed",
    label: "Rename graph specification",
  },
  {
    slice: "viewAppliers",
    call: () => useApp.getState().facetByColumn("a", 0),
    effect: () => useApp.getState().facetKey,
    expected: 0,
    label: "facet by column",
  },
];

describe("the on-demand store actions load on first use", () => {
  it.each(CASES)("$slice: a call made before the load lands runs once it has, as one undo step", async (c) => {
    if (c.slice === "graphBuilder") {
      useApp.setState({ savedPlotSpecs: [{ id: "s1", name: "Spec", createdAt: "t", modifiedAt: "t", spec: {} }] as never });
    }
    const before = c.effect();
    c.call();
    expect(c.effect()).toEqual(before); // the bodies are not in yet
    expect(labels()).toEqual([]);

    await warmMoreActions();
    await vi.waitFor(() => expect(c.effect()).toEqual(c.expected));
    expect(labels()).toEqual([c.label]);
  });

  it("two quick calls in a row land in call order", async () => {
    useApp.getState().setRowsExcluded("a", [0]);
    useApp.getState().toggleRowExcluded("a", 1);
    useApp.getState().toggleRowExcluded("a", 0);
    expect(useApp.getState().datasets[0].excludedRows).toBeUndefined();

    await warmMoreActions();
    await vi.waitFor(() => expect(labels()).toHaveLength(3));
    expect(useApp.getState().datasets[0].excludedRows).toEqual([1]);
    expect(labels()).toEqual(["row exclusion", "row exclusion", "row exclusion"]);
  });

  it("is synchronous once warm, and returns the body's own result", async () => {
    await warmMoreActions();
    useApp.setState({ savedPlotSpecs: [] });
    const id = useApp.getState().saveAsPlotSpec("Graph", {} as never);
    expect(id).toEqual(expect.any(String));
    expect(useApp.getState().savedPlotSpecs.map((p) => p.id)).toEqual([id]);
    expect(useApp.getState().activePlotSpecId).toBe(id);
    expect(labels()).toEqual(["Save graph specification"]);

    // A refusal comes back as the body's own value too (and records no history).
    expect(useApp.getState().quickPlotDataset("missing")).toBe(false);
    expect(useApp.getState().createQuickFigureFromMapping("missing", {} as never, {} as never)).toBe(false);
    expect(useApp.getState().duplicatePageDocument("missing")).toBeNull();
    expect(labels()).toEqual(["Save graph specification"]);
  });

  it("an async action called cold resolves, and the next call is synchronous", async () => {
    const pending = useApp.getState().canPasteWorkbook(); // cold: the first call starts the load
    expect(pending).toBeInstanceOf(Promise);
    await expect(pending).resolves.toBe(false); // no clipboard in the test environment
    expect(useApp.getState().duplicatePageDocument("p1")).toEqual(expect.any(String)); // warm now: synchronous
    expect(useApp.getState().pages).toHaveLength(2);
    expect(labels()).toEqual(["duplicate figure page"]);
  });

  it("slice 41: add / edit a computed column is synchronous once warm and returns its boolean", async () => {
    await warmMoreActions();
    useApp.setState({ datasets: [{ id: "a", name: "A", data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["Y"], units: [""], metadata: {} } }] as never });
    expect(useApp.getState().addFormula("a", "Double", "A * 2")).toBe(true);
    expect(useApp.getState().datasets[0].formulas?.map((f) => f.name)).toEqual(["Double"]);
    expect(useApp.getState().updateFormula("a", 0, { name: "Twice" })).toBe(true);
    expect(useApp.getState().datasets[0].formulas?.[0].name).toBe("Twice");
    expect(useApp.getState().updateFormula("a", 5, { name: "No such column" })).toBe(false);
    expect(useApp.getState().addFormula("missing", "X", "A")).toBe(false);
    expect(labels()).toEqual(["add column", "edit column"]);
  });

  it("slice 41: a cold Origin figure apply counts as deferred until the body has run", async () => {
    expect(originApplyDeferred()).toBe(false);
    useApp.getState().applyOriginFigure("no-such-figure"); // cold: waits for the bodies
    expect(originApplyDeferred()).toBe(true); // the Stage's sign keeps holding
    await warmMoreActions();
    await vi.waitFor(() => expect(originApplyDeferred()).toBe(false));
  });

  it("a body that will not load is reported once and changes nothing", async () => {
    vi.doMock("./moreActionsRun", () => {
      throw new Error("network error");
    });
    const before = useApp.getState().datasets;

    useApp.getState().addDatasetTag("a", "x");
    useApp.getState().setRowsExcluded("a", [0]);
    await warmMoreActions();

    const s = useApp.getState();
    expect(s.status).toBe("Editing tools failed to load. Reload to try again.");
    expect(dangerToasts()).toEqual([s.status]);
    expect(s.datasets).toBe(before);
    expect(s.history).toEqual([]);

    // A cold call after the failure is refused: it never queues, and says so once.
    useApp.getState().addDatasetTag("a", "y");
    expect(useApp.getState().status).toBe("Editing tools failed to load; nothing was changed. Reload to try again.");
    expect(useApp.getState().datasets).toBe(before);
  });
});
