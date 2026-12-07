// F4.2c (a): a spatial Origin panel draws its dataset's excluded and
// filter-dropped rows as every other plot does (hidden, or muted "(excluded)"
// companions), where it used to draw them as ordinary data while "Export
// page…" left them out. `fetchPlot` is mocked to its offline column packing so
// the rows are the dataset's own.

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SpatialPanel } from "../../lib/multipanel";
import type { Dataset } from "../../lib/types";
import { fetchSpatialPanel, spatialEmptyNote } from "./spatialPanelFetch";

const { fetchPlot } = vi.hoisted(() => ({ fetchPlot: vi.fn() }));
vi.mock("../../lib/plotdata", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/plotdata")>()),
  fetchPlot,
}));

const PANEL: SpatialPanel = {
  datasetId: "d1", xKey: null, yKeys: [0], xLim: [0, 2], yLim: [1, 3], xLog: false, yLog: false, row: 0, col: 0,
};

function dataset(excludedRows?: number[]): Dataset {
  return {
    id: "d1",
    name: "book",
    data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["signal"], units: [""], metadata: {} },
    ...(excludedRows ? { excludedRows } : {}),
  };
}

beforeEach(() => {
  fetchPlot.mockReset();
  fetchPlot.mockResolvedValue({
    data: [
      [0, 1, 2],
      [1, 2, 3],
    ],
    series: [{ label: "signal" }],
    xLabel: "time",
    xUnit: "",
  });
});

describe("fetchSpatialPanel draws excluded rows as the app mode says", () => {
  it("without excluded rows, the fetched series is drawn untouched", async () => {
    const { payload } = await fetchSpatialPanel(PANEL, dataset(), "Line", "grey");
    expect(payload.data).toEqual([
      [0, 1, 2],
      [1, 2, 3],
    ]);
  });

  it("hide: the excluded row is a gap", async () => {
    const { payload } = await fetchSpatialPanel(PANEL, dataset([1]), "Line", "hide");
    expect(payload.data[1]).toEqual([1, undefined, 3]);
    expect(payload.series).toHaveLength(1);
  });

  it("grey: the excluded row moves to a muted '(excluded)' companion", async () => {
    const { payload } = await fetchSpatialPanel(PANEL, dataset([1]), "Line", "grey");
    expect(payload.data.slice(1)).toEqual([
      [1, undefined, 3],
      [null, 2, null],
    ]);
    expect(payload.series[1]).toMatchObject({ label: "signal (excluded)", kind: "points", muted: true });
  });

  it("a panel with dropped rows is never server-decimated (the mask indexes dataset rows)", async () => {
    const big: Dataset = {
      ...dataset([1]),
      data: {
        time: Array.from({ length: 50_000 }, (_, i) => i),
        values: Array.from({ length: 50_000 }, (_, i) => [i]),
        labels: ["signal"], units: [""], metadata: {},
      },
    };
    await fetchSpatialPanel(PANEL, big, "Line", "hide");
    expect(fetchPlot.mock.calls[0][6]).toBeNull();
    await fetchSpatialPanel(PANEL, { ...big, excludedRows: [] }, "Line", "hide");
    expect(fetchPlot.mock.calls[1][6]).not.toBeNull();
  });
});

describe("fetchSpatialPanel: Origin's asymmetric / X error bars (lane E2)", () => {
  it("builds the panel's spans from its own error bindings, keyed like the payload", async () => {
    const ds: Dataset = {
      id: "d1",
      name: "book",
      data: { time: [0, 1, 2], values: [[1, 0.1, 0.3], [2, 0.2, 0.4], [3, 0.1, 0.5]], labels: ["y", "up", "x"], units: ["", "", ""], metadata: {} },
    };
    const p: SpatialPanel = {
      ...PANEL, hiddenChannels: [1, 2],
      errors: [{ channel: 1, target: 0, axis: "y", side: "+" }, { channel: 2, target: 0, axis: "x", side: "both" }],
    };
    const { errorSpans } = await fetchSpatialPanel(p, ds, "Line", "grey");
    // half a Y pair draws nothing (never invents the other side); the X bars draw
    expect(errorSpans.get(1)).toEqual([{ axis: "x", plus: [0.3, 0.4, 0.5], minus: [0.3, 0.4, 0.5] }]);
  });
});

// Ledger R-36: a layer whose curves are all left out keeps its cell and says
// why, worded like the single plot's empty notice, over the plot (no clicks).
describe("spatialEmptyNote", () => {
  it("is a centred, click-through status note with the panel's text", () => {
    const note = spatialEmptyNote("No curves: left out");
    expect(note.getAttribute("role")).toBe("status");
    expect(note.textContent).toBe("No curves: left out");
    expect(note.style.pointerEvents).toBe("none");
    expect(note.style.position).toBe("absolute");
  });
});

describe("fetchSpatialPanel names the levels of a text X", () => {
  it("an Origin text X column gives the panel its category labels, as the single plot and the export do", async () => {
    const ds = dataset();
    ds.data = { ...ds.data, time: [1, 2, 3], metadata: { x_category_labels: ["As deposited", "325 °C", "525 °C"], x_column_name: "Sample" } };
    const { payload } = await fetchSpatialPanel(PANEL, ds, "Line", "grey");
    expect(payload.xCategories).toEqual(["As deposited", "325 °C", "525 °C"]);
    expect(payload.xCategoryBase).toBe(1);
  });
  it("a numeric X is left alone", async () => {
    const { payload } = await fetchSpatialPanel(PANEL, dataset(), "Line", "grey");
    expect(payload.xCategories).toBeUndefined();
  });
});

describe("the note of an empty cell stands clear of the panel's own label", () => {
  it("starts below the label row and shrinks its text to fit a small cell", async () => {
    const { emptyNoteFit, spatialEmptyNote } = await import("./spatialPanelFetch");
    const text = "Left out of this page: Book5 column B (X A): Origin draws it as a plot type not rebuilt here (e.g. a pie in a page of several graphs)";
    const fit = emptyNoteFit(text, 240, 105);
    expect(fit.top).toBeGreaterThanOrEqual(fit.font * 2);
    expect(Math.ceil(text.length / Math.floor((240 - 12) / (fit.font * 0.64))) * fit.font * 1.35).toBeLessThanOrEqual(105 - fit.top);
    const over = document.createElement("div");
    Object.defineProperty(over, "clientWidth", { value: 240 });
    Object.defineProperty(over, "clientHeight", { value: 105 });
    const el = spatialEmptyNote(text, over);
    expect(el.style.paddingTop).toBe(`${fit.top}px`);
    expect(spatialEmptyNote("x").style.paddingTop).toBe("0px"); // no cell given: as before
  });
});
