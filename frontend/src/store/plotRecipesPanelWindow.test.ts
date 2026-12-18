// Q6 (c): a plot recipe saved from a COMPOSITE panel window (the Library's
// "Panel: side by side / stacked / grid" quick picks, `kind: "panel"`)
// captures the window by NAME -- the datasets' names + the layout -- and
// applying it opens a NEW composite window over the datasets the user has
// selected (in selection order), never the sheets the recipe came from. Real `useApp` store end to
// end, the same style plotRecipesSpatial.test.ts uses.

import { beforeEach, describe, expect, it } from "vitest";

import { parseRecipe, sanitizeRecipes } from "../lib/plotRecipeIO";
import { serializeRecipe } from "../lib/plotRecipe";
import type { Dataset } from "../lib/types";
import { useGlobalPlotRecipes } from "./globalPlotRecipes";
import { useApp } from "./useApp";

function dataset(id: string): Dataset {
  return {
    id,
    name: `${id}.xy`,
    data: {
      time: [0, 1, 2],
      values: [[10, 100], [20, 200], [30, 300]],
      labels: ["2theta", "Intensity"],
      units: ["deg", "cps"],
      metadata: { technique: "xrd.powder" },
    },
  };
}

function resetStore(datasets: Dataset[]) {
  useApp.setState({
    datasets,
    activeId: null,
    selectedIds: [],
    plotWindows: [],
    focusedWindowId: null,
    editableFigures: [],
    plotRecipes: [],
    pendingRecipeApplication: null,
    composition: null,
    facetKey: null,
    mapViews: {},
    history: [],
    future: [],
    status: "",
  });
  useGlobalPlotRecipes.setState({ recipes: [], hydrated: true });
}

/** Save a recipe from a live "Panel: side by side" window over d1, d2, d3. */
async function saveTrio(): Promise<string> {
  resetStore([dataset("d1"), dataset("d2"), dataset("d3")]);
  const win = useApp.getState().createPanelWindow(["d1", "d2", "d3"], "row");
  const id = await useApp.getState().saveAsPlotRecipe("Trio", "d1", win);
  expect(id).not.toBeNull();
  return id!;
}

const panelWindows = () => useApp.getState().plotWindows.filter((w) => w.kind === "panel");

beforeEach(() => resetStore([dataset("d1")]));

describe("saveAsPlotRecipe from a composite panel window", () => {
  it("captures the window's datasets by name (the source as null) and its layout", async () => {
    await saveTrio();
    const [recipe] = useApp.getState().plotRecipes;
    expect(recipe.panelWindow).toEqual({ datasets: [null, "d2.xy", "d3.xy"], layout: "row" });
    expect(recipe.panels).toBeNull();
    expect(recipe.technique).toBe("xrd.powder");
  });

  it("fails closed when the dataset is not one of the window's panels", async () => {
    resetStore([dataset("d1"), dataset("d2"), dataset("d9")]);
    const win = useApp.getState().createPanelWindow(["d1", "d2"], "column");
    expect(await useApp.getState().saveAsPlotRecipe("X", "d9", win)).toBeNull();
    expect(useApp.getState().plotRecipes).toHaveLength(0);
    expect(useApp.getState().status).toContain("unavailable");
  });

  it("survives the export/import and workspace boundaries; a v3 recipe without it still loads", async () => {
    await saveTrio();
    const [recipe] = useApp.getState().plotRecipes;
    expect(recipe.panelWindow).toBeDefined();
    expect(parseRecipe(serializeRecipe(recipe)).panelWindow).toEqual(recipe.panelWindow);
    expect(sanitizeRecipes([recipe])[0].panelWindow).toEqual(recipe.panelWindow);
    const [plain] = sanitizeRecipes([{ ...recipe, panelWindow: undefined }]);
    expect(plain.panelWindow).toBeUndefined();
    const [bad] = sanitizeRecipes([{ ...recipe, panelWindow: { datasets: [42], layout: "spiral" } }]);
    expect(bad.panelWindow).toBeUndefined();
  });
});

describe("applying a captured composite panel window", () => {
  it("opens a new panel window over the SELECTION in its order, never the recipe's own sheets", async () => {
    const id = await saveTrio();
    const saved = useApp.getState().plotRecipes;
    useApp.setState({ datasets: [dataset("d1"), dataset("d2"), dataset("d3"), dataset("d4"), dataset("d5")], plotWindows: [], plotRecipes: saved, selectedIds: ["d5", "d4"] });

    expect(await useApp.getState().applyPlotRecipe(id, "d4")).toBe(true);

    const wins = panelWindows();
    expect(wins).toHaveLength(1);
    expect(wins[0].panel).toEqual({ datasetIds: ["d5", "d4"], layout: "row" });
    expect(useApp.getState().status).toContain('applied plot recipe "Trio"');
    expect(useApp.getState().editableFigures).toHaveLength(0); // no stray single-plot figure
  });

  it("with only the target selected the window holds the target alone (d2 and d3 stay out)", async () => {
    const id = await saveTrio();
    const saved = useApp.getState().plotRecipes;
    useApp.setState({ datasets: [dataset("d1"), dataset("d2"), dataset("d3"), dataset("d4")], plotWindows: [], plotRecipes: saved, selectedIds: [] });
    expect(await useApp.getState().applyPlotRecipe(id, "d4")).toBe(true);
    expect(panelWindows()[0].panel?.datasetIds).toEqual(["d4"]); // the recipe's window was not split, so neither is this one
  });

  it("applying twice makes two windows and leaves the first alone", async () => {
    const id = await saveTrio();
    const saved = useApp.getState().plotRecipes;
    useApp.setState({ datasets: [dataset("d1"), dataset("d2"), dataset("d4")], plotWindows: [], plotRecipes: saved, selectedIds: ["d4", "d2"] });
    await useApp.getState().applyPlotRecipe(id, "d4");
    const first = panelWindows()[0];
    await useApp.getState().applyPlotRecipe(id, "d4");
    expect(panelWindows()).toHaveLength(2);
    expect(panelWindows().find((w) => w.id === first.id)).toEqual(first);
  });

  it("installs the recorded map view on the target, as a plot-window recipe does", async () => {
    resetStore([dataset("d1"), dataset("d2")]);
    useApp.setState({ mapViews: { d1: { colormap: "magma", logZ: true, colorLimits: [1, 100], slices: [], annotations: [] } } });
    const win = useApp.getState().createPanelWindow(["d1", "d2"], "row");
    const id = (await useApp.getState().saveAsPlotRecipe("Mapped pair", "d1", win))!;
    useApp.setState({ datasets: [dataset("d1"), dataset("d2"), dataset("d4")], plotWindows: [] });

    expect(await useApp.getState().applyPlotRecipe(id, "d4")).toBe(true);
    expect(useApp.getState().mapViews.d4).toMatchObject({ colormap: "magma", logZ: true, colorLimits: [1, 100] });
  });
});

describe("the window's 'One panel per channel' option in a recipe", () => {
  const multi = (id: string): Dataset => ({ ...dataset(id), name: `${id}.xy`, data: { ...dataset(id).data, values: [[1, 2, 3], [4, 5, 6]], time: [0, 1], labels: ["x", "A", "B"], units: ["", "", ""] } });
  const cellsOf = (w: { panel?: { datasetIds: string[]; cellChannels?: (number | null)[] } }) => w.panel!;

  async function saveSplitPair(): Promise<string> {
    resetStore([multi("d1"), multi("d2")]);
    const win = useApp.getState().createPanelWindow(["d1", "d2"], "row");
    expect(cellsOf(panelWindows()[0]).cellChannels).toBeUndefined(); // two sheets: one cell each
    const { setPanelChannelSplit } = await import("./panelChannelSplit");
    setPanelChannelSplit(win, true);
    expect(cellsOf(panelWindows()[0]).datasetIds).toHaveLength(6);
    return (await useApp.getState().saveAsPlotRecipe("Split pair", "d1", win))!;
  }

  it("a split several-sheet window is captured with the option and applies split again", async () => {
    const id = await saveSplitPair();
    const [recipe] = useApp.getState().plotRecipes;
    expect(recipe.panelWindow).toEqual({ datasets: [null, "d2.xy"], layout: "row", split: true });
    expect(sanitizeRecipes([recipe])[0].panelWindow?.split).toBe(true);
    const saved = useApp.getState().plotRecipes;
    useApp.setState({ datasets: [multi("d1"), multi("d2"), multi("d4"), multi("d5")], plotWindows: [], plotRecipes: saved, selectedIds: ["d4", "d5"] });
    expect(await useApp.getState().applyPlotRecipe(id, "d4")).toBe(true);
    const p = cellsOf(panelWindows()[0]);
    expect(p.datasetIds).toEqual(["d4", "d4", "d4", "d5", "d5", "d5"]);
    expect(p.cellChannels).toEqual([0, 1, 2, 0, 1, 2]);
  });

  it("a single-sheet window the user merged comes back merged; one left split records nothing", async () => {
    resetStore([multi("d1")]);
    const win = useApp.getState().createPanelWindow(["d1"], "row");
    expect(cellsOf(panelWindows()[0]).datasetIds).toHaveLength(3); // a one-dataset window opens split
    await useApp.getState().saveAsPlotRecipe("Default", "d1", win);
    expect(useApp.getState().plotRecipes[0].panelWindow?.split).toBeUndefined();
    const { setPanelChannelSplit } = await import("./panelChannelSplit");
    setPanelChannelSplit(win, false);
    const id = (await useApp.getState().saveAsPlotRecipe("Merged", "d1", win))!;
    expect(useApp.getState().plotRecipes.find((r) => r.id === id)?.panelWindow?.split).toBe(false);
    useApp.setState({ plotWindows: [] });
    await useApp.getState().applyPlotRecipe(id, "d1");
    expect(cellsOf(panelWindows()[0]).datasetIds).toEqual(["d1"]);
  });
});
