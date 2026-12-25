// Tests for MAIN_PLAN #10 (re-import a dataset from its source file). Six
// branches per the plan: shape-preserved keeps exclusions/roles; row-count
// change clears + toasts; corrections re-applied through the chokepoint;
// no-source fallback (file picker); failure leaves state untouched; undo
// restores the pre-reimport dataset in one step.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { applyCorrections as applyCorrectionsApi, importFile, uploadFile } from "../lib/api";
import { askConfirm } from "../components/overlays/ConfirmDialog";
import { createFigureDocument, type FigureDocument } from "../lib/figureDocument";
import { defaultDenseChannels } from "../lib/plotdata";
import { defaultPlotView, type PlotWindow } from "../lib/plotview";
import { peakDataFingerprint, peakTableFromFit } from "../lib/peakTableFit";
import type { DataStruct, Dataset } from "../lib/types";
import { toast } from "./toasts";
import { useApp } from "./useApp";

vi.mock("../lib/api", () => ({
  applyCorrections: vi.fn(),
  uploadFile: vi.fn(),
  fetchBookData: vi.fn(),
  importFile: vi.fn(),
  guessImportSettings: vi.fn(),
  parseImportText: vi.fn(),
}));

const openFilePickerMock = vi.fn();
vi.mock("../lib/openFilePicker", () => ({
  IMPORT_ACCEPT: "",
  openFilePicker: (...args: unknown[]) => openFilePickerMock(...(args as [(files: File[]) => void, string?])),
}));

vi.mock("./toasts", () => ({ toast: vi.fn() }));
vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../lib/desktopBridge", () => ({
  hasDesktopShell: vi.fn(() => false),
  pathState: vi.fn(async () => "unknown"),
  grantSourceReadPaths: vi.fn(async (paths: string[]) => paths),
}));

const raw: DataStruct = {
  time: [1, 2, 3],
  values: [[10], [20], [30]],
  labels: ["m"],
  units: ["emu"],
  metadata: {},
};

const fresh: DataStruct = {
  time: [1, 2, 3],
  values: [[11], [21], [31]],
  labels: ["m"],
  units: ["emu"],
  metadata: {},
};

function baseDataset(over: Partial<Dataset> = {}): Dataset {
  return {
    id: "d1",
    name: "sample.dat",
    data: raw,
    source: { kind: "path", path: "/data/sample.dat" },
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  useApp.setState({
    datasets: [],
    activeId: null,
    selectedIds: [],
    worksheetId: null,
    originFigures: [],
    reports: [],
    figureDocs: [],
    editableFigures: [],
    history: [],
    future: [],
    status: "",
    groupKey: null,
  });
});

describe("reimportDataset — shape preserved", () => {
  it("keeps excludedRows/filter/channelRoles/formulas when the shape is unchanged", async () => {
    vi.mocked(importFile).mockResolvedValue(fresh);
    useApp.setState({
      datasets: [
        baseDataset({
          excludedRows: [1],
          filter: [{ col: 0, kind: "range", min: 0, max: 100 }],
          channelRoles: { 0: "label" },
          channelTypes: { 0: "continuous" },
        }),
      ],
    });

    await useApp.getState().reimportDataset("d1");

    expect(importFile).toHaveBeenCalledWith("/data/sample.dat");
    const ds = useApp.getState().datasets[0];
    expect(ds.data).toEqual(fresh);
    expect(ds.excludedRows).toEqual([1]);
    expect(ds.filter).toEqual([{ col: 0, kind: "range", min: 0, max: 100 }]);
    expect(ds.channelRoles).toEqual({ 0: "label" });
    expect(ds.channelTypes).toEqual({ 0: "continuous" });
    // identity fields preserved
    expect(ds.id).toBe("d1");
    expect(ds.name).toBe("sample.dat");
  });

  it("keeps the live view's channel-keyed state when the shape is unchanged", async () => {
    vi.mocked(importFile).mockResolvedValue(fresh); // same 1-column shape
    useApp.setState({
      datasets: [baseDataset()],
      activeId: "d1",
      hiddenChannels: [0],
      seriesStyles: { 0: { color: "#ff0000" } },
    });

    await useApp.getState().reimportDataset("d1");

    const s = useApp.getState();
    expect(s.hiddenChannels).toEqual([0]); // unchanged shape → styles still apply
    expect(s.seriesStyles).toEqual({ 0: { color: "#ff0000" } });
  });

  it("keeps id/name/tags/group/notes across the swap", async () => {
    vi.mocked(importFile).mockResolvedValue(fresh);
    useApp.setState({
      datasets: [baseDataset({ tags: ["MvsH"], group: "batch1", notes: "sample A" })],
    });
    await useApp.getState().reimportDataset("d1");
    const ds = useApp.getState().datasets[0];
    expect(ds.tags).toEqual(["MvsH"]);
    expect(ds.group).toBe("batch1");
    expect(ds.notes).toBe("sample A");
  });
});

// BUGS_AND_ISSUES BUG-001, implementation checklist item 2 ("Verify that
// user-customized channel visibility is not overwritten after the initial
// default is established"). The "keeps the live view's channel-keyed state
// when the shape is unchanged" test above already pins the GENERIC guarantee
// (store/reimport.ts: `viewReset` is only computed `shapeChanged ? ... :
// null`, so an unchanged-shape reimport never touches `yKeys`/
// `hiddenChannels`); this is the NCNR-.refl-SPECIFIC case the checklist item
// asked for, because for THIS file the "initial default" is not the usual
// "everything plotted" -- it's the parser's `default_value_channels: [0]`
// hint (`lib/plotdata.ts`'s `defaultDenseChannels`), and the risk is a
// re-derivation collapsing a deliberate widening of that default back down.
//
// Values below are five real rows of `tests/golden/ncnr_j395_default.json`
// (the frozen parse of `tests/fixtures/ncnr_j395.refl`) -- "base" is rows
// 0-4, "fresh" is rows 5-9 of the SAME file, standing in for an instrument
// re-run that rewrites the same columns with new numbers.
describe("reimportDataset — NCNR .refl channel-visibility customization survives a same-shape reimport (BUG-001 checklist item 2)", () => {
  const reflLabels = ["Intensity", "uncertainty", "resolution"];
  const reflUnits = ["counts", "counts", "1/Ang"];
  const reflMetadata = {
    x_column_name: "Qz",
    parser_name: "import_ncnr_refl",
    default_value_channels: [0],
    error_roles: [
      { channel: 1, target: 0, axis: "y" as const, side: "both" as const },
      { channel: 2, target: -1, axis: "x" as const, side: "both" as const },
    ],
    error_channels: { 0: 1 },
  };

  const reflBase: DataStruct = {
    time: [0.0074473497059, 0.0078680679047, 0.008342898412, 0.0088334445027, 0.009338185424],
    values: [
      [1.086612118, 0.020429255703, 0.00091856511932],
      [1.07206817, 0.011740351611, 0.00095669551269],
      [1.0641516064, 0.0093020629222, 0.00097803208734],
      [1.0518306308, 0.0074678843633, 0.0010077631213],
      [1.044353347, 0.0065797453572, 0.0010242748316],
    ],
    labels: reflLabels,
    units: reflUnits,
    metadata: reflMetadata,
  };

  // Same columns, same row count -- reimportShapeChanged/reimportColumnsChanged
  // must both read false against this pair.
  const reflFresh: DataStruct = {
    time: [0.0098346085646, 0.010331653015, 0.010820676984, 0.011323238578, 0.011828358518],
    values: [
      [1.028032216, 0.0058593323704, 0.0010535395023],
      [1.036627133, 0.0053986612779, 0.0010631912032],
      [1.0456216961, 0.0050783894897, 0.0010788482498],
      [1.0288188458, 0.0047557644572, 0.0010819135333],
      [0.99449471054, 0.0045888117936, 0.0010726269878],
    ],
    labels: reflLabels,
    units: reflUnits,
    metadata: reflMetadata,
  };

  it("only the measured channel is the default (before any customization)", () => {
    // lib/plotdata.ts's default-visibility logic (the acceptance criterion:
    // "opens with only its measured reflectivity/intensity curve selected").
    expect(defaultDenseChannels(reflBase, null)).toEqual([0]);
  });

  it("a customization that WIDENS the default (plotting uncertainty as an ordinary series) survives a same-shape reimport", async () => {
    vi.mocked(importFile).mockResolvedValue(reflFresh);
    useApp.setState({
      datasets: [baseDataset({ data: reflBase, errorRoles: reflMetadata.error_roles })],
      activeId: "d1",
      yKeys: null, // the untouched default -- resolves to [0] via defaultDenseChannels
      hiddenChannels: [],
    });

    // The user explicitly chooses to also plot "uncertainty" as a normal
    // series (e.g. the Channels card's checkbox) -- exactly what the
    // acceptance criteria says must stay possible AND stick.
    useApp.setState({ yKeys: [0, 1] });
    expect(useApp.getState().yKeys).toEqual([0, 1]);

    await useApp.getState().reimportDataset("d1");

    const s = useApp.getState();
    // Same shape -> viewReset is null -> yKeys must NOT be re-derived back
    // down to the bare default.
    expect(s.yKeys).toEqual([0, 1]);
    expect(s.datasets[0].data).toEqual(reflFresh); // the reimport itself did happen
    // Same-shape reimport doesn't touch `errorRoles` at all (only the
    // `columnsChanged` branch does) -- the parser-declared Y/X roles must
    // still be exactly what they were (BUGS_AND_ISSUES BUG-001's other open
    // "reimport round-tripping of the declared roles" question).
    expect(s.datasets[0].errorRoles).toEqual(reflMetadata.error_roles);
  });

  it("a customization that HIDES the default series survives a same-shape reimport", async () => {
    vi.mocked(importFile).mockResolvedValue(reflFresh);
    useApp.setState({
      datasets: [baseDataset({ data: reflBase, errorRoles: reflMetadata.error_roles })],
      activeId: "d1",
      yKeys: null,
      hiddenChannels: [],
    });

    // The user hides the (only) default-plotted series via the interactive
    // legend, leaving nothing drawn on purpose.
    useApp.setState({ hiddenChannels: [0] });

    await useApp.getState().reimportDataset("d1");

    expect(useApp.getState().hiddenChannels).toEqual([0]);
  });
});

describe("reimportDataset — row/column count change", () => {
  it("clears the ROW-indexed excludedRows and toasts on a row-count change, but keeps the COLUMN-indexed filter (columns unchanged)", async () => {
    vi.mocked(importFile).mockResolvedValue({ ...fresh, time: [1, 2], values: [[11], [21]] });
    useApp.setState({
      datasets: [baseDataset({ excludedRows: [1], filter: [{ col: 0, kind: "range", min: 0, max: 100 }] })],
    });

    await useApp.getState().reimportDataset("d1");

    const ds = useApp.getState().datasets[0];
    expect(ds.excludedRows).toBeUndefined();
    expect(ds.filter).toEqual([{ col: 0, kind: "range", min: 0, max: 100 }]);
    expect(toast).toHaveBeenCalledWith(expect.stringContaining("changed shape"), "info");
  });

  it("B-38: a row-count change re-derives the fresh book's fully masked Origin rows (as a fresh import), never keeps the stale ones", async () => {
    vi.mocked(importFile).mockResolvedValue({ ...fresh, time: [1, 2], values: [[11], [21]], metadata: { origin_excluded_rows: [1, 7] } });
    useApp.setState({ datasets: [baseDataset({ excludedRows: [0, 2] })] });

    await useApp.getState().reimportDataset("d1");

    expect(useApp.getState().datasets[0].excludedRows).toEqual([1]); // 7 is past the fresh rows
  });

  it("B-38 control: a same-shape reimport keeps the user's exclusions (an un-excluded masked row stays un-excluded)", async () => {
    vi.mocked(importFile).mockResolvedValue({ ...fresh, metadata: { origin_excluded_rows: [1] } });
    useApp.setState({ datasets: [baseDataset({ excludedRows: [2] })] });

    await useApp.getState().reimportDataset("d1");

    expect(useApp.getState().datasets[0].excludedRows).toEqual([2]);
  });

  it("clears row/column-indexed state on a BASE column-count change", async () => {
    vi.mocked(importFile).mockResolvedValue({
      ...fresh,
      labels: ["m", "T"],
      units: ["emu", "K"],
      values: [[11, 1], [21, 2], [31, 3]],
    });
    useApp.setState({ datasets: [baseDataset({ channelRoles: { 0: "label" } })] });

    await useApp.getState().reimportDataset("d1");

    expect(useApp.getState().datasets[0].channelRoles).toBeUndefined();
  });

  // Round 7 (adversarial review, item 3): `errorRoles` is exactly as
  // column-index-keyed as channelRoles/channelTypes -- a binding's
  // `channel`/`target` are indices into the OLD column layout -- but was
  // missing from this clear list. Latent before this branch (nothing
  // stamped `errorRoles` on most Origin imports); now that
  // lib/originBookRoles.ts stamps it on essentially every Origin re-import,
  // a re-shaped re-import leaves a stale binding pointing at whatever
  // column now happens to sit at that old index, drawing whiskers from the
  // wrong data with no `sanitizeBindings` pass on this path to catch it.
  it("clears errorRoles (column-index-keyed, same as channelRoles) on a column-count change", async () => {
    vi.mocked(importFile).mockResolvedValue({
      ...fresh,
      labels: ["m", "T"],
      units: ["emu", "K"],
      values: [[11, 1], [21, 2], [31, 3]],
    });
    useApp.setState({
      datasets: [baseDataset({ errorRoles: [{ channel: 0, target: -1, axis: "x", side: "both" }] })],
    });

    await useApp.getState().reimportDataset("d1");

    expect(useApp.getState().datasets[0].errorRoles).toBeUndefined();
  });

  // SILENT_STATE_CORRUPTION_PLAN #6/#7 (task 7): `fitSpec.yKey` is exactly as
  // column-index-keyed as channelRoles/channelTypes/errorRoles above, but the
  // columnsChanged clear list never named it -- an in-range-but-now-WRONG
  // yKey survives verbatim, `recomputeStaleFits` refits the wrong column, and
  // `stampRecompute` silently overwrites the saved `params` with a fit of
  // data the user never asked to fit.
  it("clears fitSpec (column-index-keyed) on a column-count change", async () => {
    vi.mocked(importFile).mockResolvedValue({
      ...fresh,
      labels: ["moment", "field"],
      units: ["emu", "Oe"],
      values: [[11, 100], [21, 200], [31, 300]],
    });
    // A saved fitSpec makes this dataset have a downstream dependency (its
    // OWN fit going stale) per computeDependencyImpact's module doc, so the
    // reimport asks for confirmation first — the user says yes.
    vi.mocked(askConfirm).mockResolvedValue(true);
    useApp.setState({
      datasets: [baseDataset({ fitSpec: { model: "Linear", xKey: null, yKey: 0, params: [1, 2] } })],
    });

    await useApp.getState().reimportDataset("d1");

    expect(useApp.getState().datasets[0].fitSpec).toBeUndefined();
  });

  // Round 7 BLOCKER (adversarial review round 2): gating errorRoles's clear
  // on `shapeChanged` (rows OR columns) rather than `columnsChanged` alone
  // wiped still-valid bindings on a harmless ROW-only reimport (e.g. an
  // appended log, same columns) -- exactly the reshape lib/reimport.ts's own
  // `reimportColumnsChanged` doc says bindings survive: "channel bindings
  // stay provably valid across a row-only reshape (column meaning is
  // untouched)". Two proofs: an ordinary binding survives, and (the sharper
  // one) a deliberate O1 `[]` marker survives AS `[]`, not collapsed to
  // `undefined` -- which would re-invite the label guesser through every
  // `errorRoles ?? inferErrorBindings(...)` reader on the next render.
  it("Round 7 BLOCKER: a ROW-only reimport (more rows, same columns) preserves an existing errorRoles binding", async () => {
    vi.mocked(importFile).mockResolvedValue({ ...fresh, time: [1, 2, 3, 4], values: [[11], [21], [31], [41]] });
    useApp.setState({
      datasets: [baseDataset({ errorRoles: [{ channel: 0, target: -1, axis: "x", side: "both" }] })],
    });

    await useApp.getState().reimportDataset("d1");

    expect(useApp.getState().datasets[0].errorRoles).toEqual([
      { channel: 0, target: -1, axis: "x", side: "both" },
    ]);
  });

  it("Round 7 BLOCKER: a ROW-only reimport preserves a deliberate empty errorRoles marker, not collapsed to undefined", async () => {
    vi.mocked(importFile).mockResolvedValue({ ...fresh, time: [1, 2, 3, 4], values: [[11], [21], [31], [41]] });
    useApp.setState({ datasets: [baseDataset({ errorRoles: [] })] });

    await useApp.getState().reimportDataset("d1");

    expect(useApp.getState().datasets[0].errorRoles).toEqual([]);
  });

  // The dataset-scoped clear above had a parallel VIEW-scoped gap: the live
  // singleton view AND every window's stored view kept channel-keyed state
  // (styles/hidden/keys) indexing the OLD columns (noted 2026-07-21, fixed).
  it("resets the live view's channel-keyed state on a shape change (active dataset)", async () => {
    vi.mocked(importFile).mockResolvedValue({
      ...fresh,
      labels: ["m", "T"],
      units: ["emu", "K"],
      values: [[11, 1], [21, 2], [31, 3]],
    });
    useApp.setState({
      datasets: [baseDataset()],
      activeId: "d1",
      hiddenChannels: [0],
      seriesStyles: { 0: { color: "#ff0000" } },
      yKeys: [1],
    });

    await useApp.getState().reimportDataset("d1");

    const s = useApp.getState();
    expect(s.hiddenChannels).toEqual([]); // reset to the new shape's defaults
    expect(s.seriesStyles).toEqual({});
    // The new shape's first plot (lib/firstPlot.ts): m alone, the T (K)
    // monitor left off -- not the stale [1].
    expect(s.yKeys).toEqual([0]);
  });

  it("resets a background window's view on a shape change, not just the singleton", async () => {
    vi.mocked(importFile).mockResolvedValue({
      ...fresh,
      labels: ["m", "T"],
      units: ["emu", "K"],
      values: [[11, 1], [21, 2], [31, 3]],
    });
    const bgWindow: PlotWindow = {
      id: "wBg",
      kind: "plot",
      title: "",
      datasetId: "d1",
      geometry: { x: 0, y: 0, w: 480, h: 360 },
      z: 0,
      winState: "normal",
      bg: "theme",
      linkGroup: null,
      pinned: false,
      view: { ...defaultPlotView(), hiddenChannels: [0], seriesStyles: { 0: { color: "#0000ff" } } },
    };
    // activeId stays null (beforeEach) so the singleton branch is skipped —
    // any reset of the window's view can only come from the window walk.
    useApp.setState({ datasets: [baseDataset()], plotWindows: [bgWindow] });

    await useApp.getState().reimportDataset("d1");

    const win = useApp.getState().plotWindows.find((w) => w.id === "wBg")!;
    expect(win.view.hiddenChannels).toEqual([]);
    expect(win.view.seriesStyles).toEqual({});
  });

  // FIGURE_AUTHORING_WORKFLOW_PLAN F4.4 review round K2: `syncPlotWindow`'s
  // reset branch computes the CORRECT reset view (`viewReset`'s `facetKey:
  // null`, same as `groupKey`) but `createPlotWindowDocument` used to ignore
  // it and re-inherit the OLD document's `bindings.facetKey` instead -- the
  // stale column index then rode straight into the rebuilt document (and out
  // to `.dwk`), so `MultiPanelStage.tsx`'s `facetCompositionFromBinding`
  // fallback would facet the RESHAPED dataset on a column index that no
  // longer means what it used to (or doesn't exist at all).
  it("clears a bound window's document.bindings.facetKey on a column-count-changing reimport", async () => {
    vi.mocked(importFile).mockResolvedValue({
      ...fresh,
      labels: ["m", "extra"],
      units: ["emu", ""],
      values: [[11, 0], [21, 0], [31, 0]],
    });
    const facetedDocument = createFigureDocument({
      id: "fig-facet", name: "Faceted", datasetId: "d1", view: defaultPlotView(), facetKey: 0,
    });
    const facetedWindow: PlotWindow = {
      id: "wFacet",
      kind: "plot",
      title: "",
      datasetId: "d1",
      geometry: { x: 0, y: 0, w: 480, h: 360 },
      z: 0,
      winState: "normal",
      bg: "theme",
      linkGroup: null,
      pinned: false,
      view: defaultPlotView(),
      document: facetedDocument,
    };
    useApp.setState({ datasets: [baseDataset()], plotWindows: [facetedWindow] });

    await useApp.getState().reimportDataset("d1");

    const win = useApp.getState().plotWindows.find((w) => w.id === "wFacet")!;
    expect(win.document?.bindings.facetKey).toBeNull();
    expect(win.view.facetKey).toBeNull();
  });

  // commitReimport reset the live view AND every bound plotWindows entry on a
  // shape change, but store/figureLifecycle.ts's `editableFigures` (a SAVED,
  // possibly-closed FigureDocument) landed later (4bdd56c, after reimport.ts's
  // last revision 40d4556) and was never wired in — its bindings/view stayed
  // stale, silently rendering the wrong columns when reopened. The bound
  // figure's indices here are IN RANGE under both layouts — a column-count
  // change still resets them, because an in-range index is not proof its
  // column still means the same thing.
  it("resets a bound saved figure's bindings/view state on a column-count change; an unbound figure is untouched", async () => {
    vi.mocked(importFile).mockResolvedValue({
      ...fresh,
      values: [[11, 300], [21, 301], [31, 302]],
      labels: ["m", "T"],
      units: ["emu", "K"],
    });
    const bound: FigureDocument = createFigureDocument({
      id: "fig-bound",
      name: "Bound",
      datasetId: "d1",
      view: {
        ...defaultPlotView(),
        yKeys: [0],
        seriesStyles: { 0: { color: "#ff0000" } },
        hiddenChannels: [0],
      },
      errors: [{ channel: 0, target: 0, axis: "y", side: "both" }],
    });
    const unbound: FigureDocument = createFigureDocument({
      id: "fig-unbound",
      name: "Unbound",
      datasetId: "d2",
      view: {
        ...defaultPlotView(),
        yKeys: [0],
        seriesStyles: { 0: { color: "#00ff00" } },
        hiddenChannels: [0],
      },
      errors: [{ channel: 0, target: 0, axis: "y", side: "both" }],
    });
    useApp.setState({ datasets: [baseDataset()], editableFigures: [bound, unbound] });

    await useApp.getState().reimportDataset("d1");

    const figures = useApp.getState().editableFigures;
    const resetBound = figures.find((d) => d.id === "fig-bound")!;
    const stillUnbound = figures.find((d) => d.id === "fig-unbound")!;
    expect(resetBound.bindings.yKeys).toBeNull();
    expect(resetBound.bindings.errors).toEqual([]);
    expect(resetBound.plot.view.seriesStyles).toEqual({});
    expect(resetBound.plot.view.hiddenChannels).toEqual([]);
    expect(stillUnbound).toBe(unbound); // different dataset — same reference, untouched
  });

  // Row-only reshapes never disturb saved figures: column meaning is provably
  // intact, and a durable document's styling should survive — unlike the live
  // view/window reset, which fires on any shape change.
  it("leaves saved figures untouched (same array reference) on a row-only reshape", async () => {
    vi.mocked(importFile).mockResolvedValue({ ...fresh, time: [1, 2], values: [[11], [21]] });
    const bound: FigureDocument = createFigureDocument({
      id: "fig-bound",
      name: "Bound",
      datasetId: "d1",
      view: { ...defaultPlotView(), yKeys: [0], seriesStyles: { 0: { color: "#ff0000" } } },
    });
    const initial = [bound];
    useApp.setState({ datasets: [baseDataset()], editableFigures: initial });

    await useApp.getState().reimportDataset("d1");

    expect(useApp.getState().editableFigures).toBe(initial);
  });

  it("leaves editableFigures untouched (same array reference) on a same-shape reimport", async () => {
    vi.mocked(importFile).mockResolvedValue(fresh); // same 1-column shape
    const bound: FigureDocument = createFigureDocument({
      id: "fig-bound",
      name: "Bound",
      datasetId: "d1",
      view: { ...defaultPlotView(), yKeys: [0] },
    });
    const initial = [bound];
    useApp.setState({ datasets: [baseDataset()], editableFigures: initial });

    await useApp.getState().reimportDataset("d1");

    expect(useApp.getState().editableFigures).toBe(initial);
  });
});

// Column-keyed fields (filter/channelRoles/channelTypes/formulas) index
// COLUMNS, not rows -- a row-only reshape (more rows, identical base
// columns) leaves every one of them provably valid, exactly like errorRoles
// above (Round 7 BLOCKER) and lib/reimport.ts's own reimportColumnsChanged
// doc: "A saved editable figure's channel bindings stay provably valid
// across a row-only reshape (column meaning is untouched)". Before this
// fix these were cleared under the wider `shapeChanged` (rows OR columns),
// which wiped them on a harmless appended-log reimport.
describe("reimportDataset — row-only reshape preserves column-keyed state", () => {
  it("preserves filter on a ROW-only reimport (more rows, same columns)", async () => {
    vi.mocked(importFile).mockResolvedValue({ ...fresh, time: [1, 2, 3, 4], values: [[11], [21], [31], [41]] });
    useApp.setState({
      datasets: [baseDataset({ filter: [{ col: 0, kind: "range", min: 0, max: 100 }] })],
    });

    await useApp.getState().reimportDataset("d1");

    expect(useApp.getState().datasets[0].filter).toEqual([{ col: 0, kind: "range", min: 0, max: 100 }]);
  });

  it("preserves channelRoles on a ROW-only reimport (more rows, same columns)", async () => {
    vi.mocked(importFile).mockResolvedValue({ ...fresh, time: [1, 2, 3, 4], values: [[11], [21], [31], [41]] });
    useApp.setState({
      datasets: [baseDataset({ channelRoles: { 0: "label" } })],
    });

    await useApp.getState().reimportDataset("d1");

    expect(useApp.getState().datasets[0].channelRoles).toEqual({ 0: "label" });
  });

  it("preserves channelTypes on a ROW-only reimport (more rows, same columns)", async () => {
    vi.mocked(importFile).mockResolvedValue({ ...fresh, time: [1, 2, 3, 4], values: [[11], [21], [31], [41]] });
    useApp.setState({
      datasets: [baseDataset({ channelTypes: { 0: "continuous" } })],
    });

    await useApp.getState().reimportDataset("d1");

    expect(useApp.getState().datasets[0].channelTypes).toEqual({ 0: "continuous" });
  });

  it("preserves formulas on a ROW-only reimport (not cleared)", async () => {
    // 1 base column ("m") + 1 formula column ("2x") = ds.data has 2 labels;
    // the freshly re-read file still reports only the 1 BASE column. (Note:
    // this test deliberately does not assert on the recomputed `ds.data`
    // contents — `recomputeData`'s own base/formula-column bookkeeping on a
    // freshly re-read (formula-column-free) payload is a separate, pre-
    // existing concern, out of scope here; only whether `formulas` itself
    // survives the row-only reshape is this gap's target.)
    vi.mocked(importFile).mockResolvedValue({
      ...fresh,
      time: [1, 2, 3, 4],
      values: [[11], [21], [31], [41]],
    });
    useApp.setState({
      datasets: [
        baseDataset({
          data: { ...raw, labels: ["m", "2x"], units: ["emu", "emu"], values: [[10, 20], [20, 40], [30, 60]] },
          formulas: [{ name: "2x", expr: "2*A" }],
        }),
      ],
    });

    await useApp.getState().reimportDataset("d1");

    expect(useApp.getState().datasets[0].formulas).toEqual([{ name: "2x", expr: "2*A" }]);
  });

  it("preserves fitSpec on a ROW-only reimport (column meaning is untouched)", async () => {
    vi.mocked(importFile).mockResolvedValue({ ...fresh, time: [1, 2, 3, 4], values: [[11], [21], [31], [41]] });
    vi.mocked(askConfirm).mockResolvedValue(true);
    useApp.setState({
      datasets: [baseDataset({ fitSpec: { model: "Linear", xKey: null, yKey: 0, params: [1, 2] } })],
    });

    await useApp.getState().reimportDataset("d1");

    expect(useApp.getState().datasets[0].fitSpec).toEqual({ model: "Linear", xKey: null, yKey: 0, params: [1, 2] });
  });
});

// Independent-review booked finding: on a COLUMN-changing reimport,
// `errorRoles` used to be unconditionally cleared to `undefined` — throwing
// away a still-derivable Origin-authoritative answer instead of RE-DERIVING
// it from the fresh `column_designations` `merge.newData` already carries.
// `lib/originBookRoles.ts`'s `originBookErrorRoles` is the SAME chokepoint
// the initial import path uses (#239) — re-running it here on the fresh
// metadata means a re-import gets exactly the binding a fresh import of the
// SAME file would produce, rather than silently downgrading to `undefined`
// and re-inviting the five `errorRoles ?? inferErrorBindings(...)` readers'
// label-guesser fallback (O1's whole point).
describe("reimportDataset — errorRoles re-derived from fresh designations on a column change (booked finding)", () => {
  it("re-derives a valid Y/Y-error binding from the fresh column_designations, instead of clearing to undefined", async () => {
    const originFresh: DataStruct = {
      time: [1, 2, 3],
      values: [[1, 0.1], [2, 0.1], [3, 0.1]],
      labels: ["R++", "dR++"],
      units: ["", ""],
      metadata: {
        origin_column_names: ["R++", "dR++"],
        column_designations: { "R++": "Y", "dR++": "Y-error" },
      },
    };
    vi.mocked(importFile).mockResolvedValue(originFresh);
    useApp.setState({ datasets: [baseDataset({ errorRoles: [{ channel: 0, target: -1, axis: "x", side: "both" }] })] });

    await useApp.getState().reimportDataset("d1");

    expect(useApp.getState().datasets[0].errorRoles).toEqual([
      { channel: 1, target: 0, axis: "y", side: "both" },
    ]);
  });

  it("re-derives Origin's deliberate 'checked: none' [] marker, not collapsed to undefined", async () => {
    const originFresh: DataStruct = {
      time: [1, 2, 3],
      values: [[1, 2], [2, 3], [3, 4]],
      labels: ["R++", "T"],
      units: ["", ""],
      metadata: {
        origin_column_names: ["R++", "T"],
        // Designations exist (Origin DID answer) but neither is an error
        // column -- the O1 "checked: none" case, which must survive as `[]`.
        column_designations: { "R++": "Y", T: "Y" },
      },
    };
    vi.mocked(importFile).mockResolvedValue(originFresh);
    useApp.setState({ datasets: [baseDataset({ errorRoles: [{ channel: 0, target: -1, axis: "x", side: "both" }] })] });

    await useApp.getState().reimportDataset("d1");

    expect(useApp.getState().datasets[0].errorRoles).toEqual([]);
  });
});

// DATA LOSS (found reviewing the scope note left on the formulas test above):
// `applyReimportMerge` called `recomputeData(merged.data, merged.formulas)`,
// and `recomputeData` STRIPS the last `formulas.length` columns before
// reapplying -- correct when the payload still carries stale computed
// columns, which is every OTHER caller's situation. But `merged.data` here is
// the FRESHLY RE-READ file, which only ever has BASE columns. Stripping
// `formulas.length` of those deletes real measurement data, and the formulas
// then evaluate to null because the column they reference is gone.
//
// With one base column "m" and one formula "2x", a reimport returned
// labels ["2x"] and values [[null], ...] -- the user's actual data destroyed,
// silently, with no toast and no error. `applyFormulas` is the already-base
// variant and is what this path needs. `recomputeData` has no other
// non-test caller.
describe("reimportDataset — a formula must not destroy the base data (data loss)", () => {
  const withFormula = () =>
    baseDataset({
      data: { ...raw, labels: ["m", "2x"], units: ["emu", "emu"], values: [[10, 20], [20, 40], [30, 60]] },
      formulas: [{ name: "2x", expr: "2*A" }],
    });

  it("keeps the base column and recomputes the formula on an UNCHANGED-shape reimport", async () => {
    vi.mocked(importFile).mockResolvedValue(fresh); // same 3 rows, same 1 base col
    useApp.setState({ datasets: [withFormula()] });

    await useApp.getState().reimportDataset("d1");

    const d = useApp.getState().datasets[0];
    expect(d.data.labels).toEqual(["m", "2x"]);
    expect(d.data.values).toEqual([
      [11, 22],
      [21, 42],
      [31, 62],
    ]);
  });

  it("keeps the base column and recomputes the formula on a ROW-only reimport", async () => {
    vi.mocked(importFile).mockResolvedValue({ ...fresh, time: [1, 2, 3, 4], values: [[11], [21], [31], [41]] });
    useApp.setState({ datasets: [withFormula()] });

    await useApp.getState().reimportDataset("d1");

    const d = useApp.getState().datasets[0];
    expect(d.data.labels).toEqual(["m", "2x"]);
    expect(d.data.values).toEqual([
      [11, 22],
      [21, 42],
      [31, 62],
      [41, 82],
    ]);
  });
});

describe("reimportDataset — corrections re-applied", () => {
  it("re-applies stored corrections to the fresh raw through applyCorrectionsApi", async () => {
    vi.mocked(importFile).mockResolvedValue(fresh);
    const corrected = { ...fresh, values: [[111], [211], [311]] };
    vi.mocked(applyCorrectionsApi).mockResolvedValue(corrected);
    useApp.setState({
      datasets: [baseDataset({ raw, corrections: { yOff: 5 } })],
    });

    await useApp.getState().reimportDataset("d1");

    expect(applyCorrectionsApi).toHaveBeenCalledWith({ dataset: fresh, params: { yOff: 5 } });
    const ds = useApp.getState().datasets[0];
    expect(ds.raw).toEqual(fresh); // the new PRISTINE raw
    expect(ds.data).toEqual(corrected); // the re-corrected data
    expect(ds.corrections).toEqual({ yOff: 5 }); // params unchanged
  });

  it("keeps categorical meaning in both fresh raw and re-corrected data", async () => {
    const categoricalFresh: DataStruct = {
      time: [1, 2, 3],
      values: [[11, 0], [21, 1], [31, 0]],
      labels: ["m", "Phase"],
      units: ["emu", ""],
      metadata: { operator: "Ada" },
      cat_levels: { 1: ["alpha", "beta"] },
      level_order: { 1: [1, 0] },
    };
    const corrected = {
      ...categoricalFresh,
      values: [[6, 0], [16, 1], [26, 0]],
    };
    vi.mocked(importFile).mockResolvedValue(categoricalFresh);
    vi.mocked(applyCorrectionsApi).mockResolvedValue(corrected);
    useApp.setState({
      datasets: [baseDataset({ raw, corrections: { yOff: 5 } })],
    });

    await useApp.getState().reimportDataset("d1");

    const ds = useApp.getState().datasets[0];
    expect(ds.raw).toEqual(categoricalFresh);
    expect(ds.data.values).toEqual([[6, 0], [16, 1], [26, 0]]);
    expect(ds.data.cat_levels).toEqual({ 1: ["alpha", "beta"] });
    expect(ds.data.level_order).toEqual({ 1: [1, 0] });
  });

  it("does not call applyCorrectionsApi when the dataset has no stored corrections", async () => {
    vi.mocked(importFile).mockResolvedValue(fresh);
    useApp.setState({ datasets: [baseDataset()] });
    await useApp.getState().reimportDataset("d1");
    expect(applyCorrectionsApi).not.toHaveBeenCalled();
    expect(useApp.getState().datasets[0].data).toEqual(fresh);
  });
});

describe("reimportDataset — no-source fallback", () => {
  it("opens the file picker and uploads instead of calling importFile", async () => {
    const file = new File(["x"], "sample.dat");
    openFilePickerMock.mockImplementation((onPick: (files: File[]) => void) => onPick([file]));
    vi.mocked(uploadFile).mockResolvedValue(fresh);
    useApp.setState({ datasets: [baseDataset({ source: undefined })] });

    await useApp.getState().reimportDataset("d1");

    expect(openFilePickerMock).toHaveBeenCalled();
    expect(uploadFile).toHaveBeenCalledWith(file);
    expect(importFile).not.toHaveBeenCalled();
    const ds = useApp.getState().datasets[0];
    expect(ds.data).toEqual(fresh);
    expect(ds.source).toBeUndefined(); // an upload still never learns a path
  });

  // DEFECT B (Sol audit P1-6, 2026-08-21): a canceled picker now settles the
  // promise with `null` (openFilePicker's new `cancel`-event handling) —
  // reimportDataset's continuation must actually run, set a brief status,
  // and attempt nothing else.
  it("settles quietly on a cancelled picker — status set, no import attempted, dataset untouched", async () => {
    openFilePickerMock.mockImplementation((onPick: (files: File[]) => void) => onPick([]));
    useApp.setState({ datasets: [baseDataset({ source: undefined })] });

    await useApp.getState().reimportDataset("d1"); // must actually resolve now

    expect(uploadFile).not.toHaveBeenCalled();
    expect(importFile).not.toHaveBeenCalled();
    expect(useApp.getState().status).toBe("re-import canceled");
    expect(useApp.getState().datasets[0].data).toEqual(raw);
    expect(useApp.getState().history).toHaveLength(0);
    expect(toast).not.toHaveBeenCalled();
  });
});

describe("reimportDataset — failure leaves state untouched", () => {
  it("a rejected importFile leaves the dataset and history untouched", async () => {
    vi.mocked(importFile).mockRejectedValue(new Error("file not found"));
    useApp.setState({ datasets: [baseDataset()] });

    await useApp.getState().reimportDataset("d1");

    const ds = useApp.getState().datasets[0];
    expect(ds.data).toEqual(raw);
    expect(useApp.getState().history).toHaveLength(0);
    expect(toast).toHaveBeenCalledWith(expect.stringContaining("failed"), "danger");
  });

  it("a book no longer present in the refreshed file leaves the dataset untouched", async () => {
    vi.mocked(importFile).mockResolvedValue({
      ...fresh,
      books: [{ lazy: false, primary: true, id: "Book1", labels: ["m"], units: ["emu"], metadata: {}, rows: 3, cols: 1 }],
    });
    useApp.setState({
      datasets: [baseDataset({ data: { ...raw, metadata: { origin_book: "Book9" } } })],
    });

    await useApp.getState().reimportDataset("d1");

    expect(useApp.getState().datasets[0].data.metadata.origin_book).toBe("Book9");
    expect(useApp.getState().history).toHaveLength(0);
  });

  it("a rejected applyCorrectionsApi (during re-apply) leaves the dataset untouched", async () => {
    vi.mocked(importFile).mockResolvedValue(fresh);
    vi.mocked(applyCorrectionsApi).mockRejectedValue(new Error("boom"));
    useApp.setState({ datasets: [baseDataset({ raw, corrections: { yOff: 5 } })] });

    await useApp.getState().reimportDataset("d1");

    const ds = useApp.getState().datasets[0];
    expect(ds.data).toEqual(raw);
    expect(useApp.getState().history).toHaveLength(0);
  });
});

describe("reimportDataset — undo", () => {
  it("undo restores the pre-reimport dataset in ONE step", async () => {
    vi.mocked(importFile).mockResolvedValue(fresh);
    useApp.setState({ datasets: [baseDataset()] });

    await useApp.getState().reimportDataset("d1");
    expect(useApp.getState().datasets[0].data).toEqual(fresh);
    expect(useApp.getState().history).toHaveLength(1); // ONE entry for the whole op

    useApp.getState().undo();

    expect(useApp.getState().datasets[0].data).toEqual(raw);
  });

  it("undo restores the pre-reimport dataset even when corrections were re-applied", async () => {
    vi.mocked(importFile).mockResolvedValue(fresh);
    const corrected = { ...fresh, values: [[111], [211], [311]] };
    vi.mocked(applyCorrectionsApi).mockResolvedValue(corrected);
    useApp.setState({ datasets: [baseDataset({ raw, corrections: { yOff: 5 } })] });

    await useApp.getState().reimportDataset("d1");
    expect(useApp.getState().history).toHaveLength(1);

    useApp.getState().undo();

    const ds = useApp.getState().datasets[0];
    expect(ds.data).toEqual(raw);
    expect(ds.raw).toEqual(raw);
  });
});

// LIBRARY_WORKBOOK_UX_PLAN PR M (L0.55): preview the downstream impact
// BEFORE committing, via the SAME `downstreamOf` closure the recalc engine
// uses (lib/dependencyImpact.ts).
describe("reimportDataset — dependency impact preview (PR M)", () => {
  it("skips the confirm entirely when nothing depends on the dataset (today's frictionless case)", async () => {
    vi.mocked(importFile).mockResolvedValue(fresh);
    useApp.setState({ datasets: [baseDataset()] });

    await useApp.getState().reimportDataset("d1");

    expect(askConfirm).not.toHaveBeenCalled();
    expect(importFile).toHaveBeenCalled();
  });

  it("previews the impact and proceeds when confirmed", async () => {
    vi.mocked(askConfirm).mockResolvedValue(true);
    vi.mocked(importFile).mockResolvedValue(fresh);
    const derived: Dataset = {
      id: "d2",
      name: "derived-sheet",
      data: raw,
      derivedFrom: { datasetId: "d1", pipeline: "x" },
    };
    useApp.setState({ datasets: [baseDataset(), derived] });

    await useApp.getState().reimportDataset("d1");

    expect(askConfirm).toHaveBeenCalledWith(
      'Re-import "sample.dat"?',
      expect.stringContaining("derived-sheet"),
      "Re-import",
    );
    expect(importFile).toHaveBeenCalled();
    expect(useApp.getState().datasets.find((d) => d.id === "d1")?.data).toEqual(fresh);
  });

  it("does nothing (zero mutation, no API call) when the preview is declined", async () => {
    vi.mocked(askConfirm).mockResolvedValue(false);
    vi.mocked(importFile).mockResolvedValue(fresh);
    const derived: Dataset = {
      id: "d2",
      name: "derived-sheet",
      data: raw,
      derivedFrom: { datasetId: "d1", pipeline: "x" },
    };
    useApp.setState({ datasets: [baseDataset(), derived] });
    const before = useApp.getState().datasets;

    await useApp.getState().reimportDataset("d1");

    expect(importFile).not.toHaveBeenCalled();
    expect(useApp.getState().datasets).toBe(before);
    expect(useApp.getState().history).toHaveLength(0);
  });
});

// LIBRARY_WORKBOOK_UX_PLAN PR M booked finding (G5 canonical-state review):
// a shape-changing reimport that invalidates a bound figure's groupKey
// surfaces a clear message instead of a raw backend ValueError later.
describe("reimportDataset — groupKey reset on reshape (PR M booked finding)", () => {
  it("clears a bound figure's groupKey/facetKey on a column-count change and toasts why", async () => {
    vi.mocked(importFile).mockResolvedValue({ ...fresh, labels: ["m", "extra"], units: ["emu", ""], values: [[11, 0], [21, 0], [31, 0]] });
    const doc = createFigureDocument({
      id: "fig1",
      name: "Figure",
      datasetId: "d1",
      view: defaultPlotView(),
      groupKey: 0,
    });
    useApp.setState({ datasets: [baseDataset()], editableFigures: [doc] });

    await useApp.getState().reimportDataset("d1");

    const updated = useApp.getState().editableFigures[0];
    expect(updated.bindings.groupKey).toBeNull();
    expect(updated.bindings.facetKey).toBeNull();
    expect(vi.mocked(toast)).toHaveBeenCalledWith(
      expect.stringContaining("grouping column no longer exists"),
      "info",
    );
  });

  it("does not toast the groupKey message when no bound figure had one set", async () => {
    vi.mocked(importFile).mockResolvedValue({ ...fresh, labels: ["m", "extra"], units: ["emu", ""], values: [[11, 0], [21, 0], [31, 0]] });
    const doc = createFigureDocument({ id: "fig1", name: "Figure", datasetId: "d1", view: defaultPlotView() });
    useApp.setState({ datasets: [baseDataset()], editableFigures: [doc] });

    await useApp.getState().reimportDataset("d1");

    expect(vi.mocked(toast)).not.toHaveBeenCalledWith(expect.stringContaining("grouping column"), "info");
  });

  it("leaves groupKey untouched on a row-only reshape (columns unchanged)", async () => {
    vi.mocked(importFile).mockResolvedValue({ ...fresh, time: [1, 2], values: [[11], [21]] }); // fewer rows, same columns
    const doc = createFigureDocument({
      id: "fig1",
      name: "Figure",
      datasetId: "d1",
      view: defaultPlotView(),
      groupKey: 0,
    });
    useApp.setState({ datasets: [baseDataset()], editableFigures: [doc] });

    await useApp.getState().reimportDataset("d1");

    expect(useApp.getState().editableFigures[0].bindings.groupKey).toBe(0);
  });

  // P1.5 review round P1: the LIVE view's groupKey singleton is a SEPARATE
  // reset target from editableFigures above (it didn't exist as a PlotView
  // field until P1.5) -- it must clear through the SAME datasetViewDefaults
  // choke point commitReimport's `viewReset` already routes xKey/yKeys
  // through on a shape-changed reimport of the ACTIVE dataset.
  it("clears the LIVE groupKey singleton on a shape-changed reimport of the active dataset", async () => {
    vi.mocked(importFile).mockResolvedValue({ ...fresh, labels: ["m", "extra"], units: ["emu", ""], values: [[11, 0], [21, 0], [31, 0]] });
    useApp.setState({ datasets: [baseDataset()], activeId: "d1", groupKey: 0 });

    await useApp.getState().reimportDataset("d1");

    expect(useApp.getState().groupKey).toBeNull();
  });
});

// PR I requirement 4: a pasted-workbook worksheet's source may not be
// reachable from the destination machine at all — Reimport must report
// "Source unavailable" and offer the LANDED P1.7 Relink Source path, never a
// raw backend error and never a silent no-op.
describe("reimportDataset — source unavailable (PR I requirement 4)", () => {
  it("reports Source unavailable and opens Relink Source, without ever calling importFile, when the desktop bridge confirms the path is missing", async () => {
    const { hasDesktopShell, pathState } = await import("../lib/desktopBridge");
    vi.mocked(hasDesktopShell).mockReturnValue(true);
    vi.mocked(pathState).mockResolvedValue("missing");
    const { useRelink } = await import("./relink");
    const openPanel = vi.fn();
    useRelink.setState({ openPanel });

    useApp.setState({ datasets: [baseDataset()] });
    await useApp.getState().reimportDataset("d1");

    expect(importFile).not.toHaveBeenCalled();
    expect(useApp.getState().status).toMatch(/source unavailable/i);
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/source unavailable/i), "danger");
    expect(openPanel).toHaveBeenCalledWith({ oldRoot: "/data" });
    // The dataset itself is left completely untouched.
    expect(useApp.getState().datasets[0].data).toEqual(raw);
  });

  it("proceeds with the ordinary reimport when the bridge reports the path is reachable", async () => {
    const { hasDesktopShell, pathState } = await import("../lib/desktopBridge");
    vi.mocked(hasDesktopShell).mockReturnValue(true);
    vi.mocked(pathState).mockResolvedValue("ok");
    vi.mocked(importFile).mockResolvedValue(fresh);

    useApp.setState({ datasets: [baseDataset()] });
    await useApp.getState().reimportDataset("d1");

    expect(importFile).toHaveBeenCalledWith("/data/sample.dat");
    expect(useApp.getState().datasets[0].data).toEqual(fresh);
  });

  it("proceeds with the ordinary reimport in browser mode (no desktop bridge) — never guesses missing", async () => {
    const { hasDesktopShell } = await import("../lib/desktopBridge");
    vi.mocked(hasDesktopShell).mockReturnValue(false);
    vi.mocked(importFile).mockResolvedValue(fresh);

    useApp.setState({ datasets: [baseDataset()] });
    await useApp.getState().reimportDataset("d1");

    expect(importFile).toHaveBeenCalledWith("/data/sample.dat");
  });

  // DEFECT C (Sol audit P1-6, 2026-08-21): an "offline" source used to fall
  // through this whole check (only "missing" was tested) and attempt the
  // ordinary reimport, which then failed with a raw "re-import failed: …"
  // toast — RelinkPanel/reopenRecent.ts already treat offline as its own
  // distinct, non-destructive state; this flow had not caught up.
  it("offline: reports a distinct message, opens Relink, and never attempts the doomed import", async () => {
    const { hasDesktopShell, pathState } = await import("../lib/desktopBridge");
    vi.mocked(hasDesktopShell).mockReturnValue(true);
    vi.mocked(pathState).mockResolvedValue("offline");
    const { useRelink } = await import("./relink");
    const openPanel = vi.fn();
    useRelink.setState({ openPanel });

    useApp.setState({ datasets: [baseDataset()] });
    await useApp.getState().reimportDataset("d1");

    expect(importFile).not.toHaveBeenCalled();
    expect(uploadFile).not.toHaveBeenCalled();
    const status = useApp.getState().status;
    expect(status).toMatch(/unreachable/i);
    // Distinct from the "missing" message (never says "not found" for an
    // offline volume — the file is presumably fine, just unmounted).
    expect(status).not.toMatch(/source unavailable/i);
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/unreachable/i), "danger");
    expect(openPanel).toHaveBeenCalledWith({ oldRoot: "/data" });
    expect(useApp.getState().datasets[0].data).toEqual(raw);
    expect(useApp.getState().history).toHaveLength(0);
  });

  // P1.1 (#303 review): `pathState` gained `permission_denied`; before this
  // it fell through to the ordinary import and failed with a raw backend
  // error. A present-but-unreadable file is neither missing nor offline and
  // is not a relink case — the user needs access restored, not a new path.
  it("permission denied: says the file exists but cannot be read, never imports, never opens Relink", async () => {
    const { hasDesktopShell, pathState } = await import("../lib/desktopBridge");
    vi.mocked(hasDesktopShell).mockReturnValue(true);
    vi.mocked(pathState).mockResolvedValue("permission_denied");
    const { useRelink } = await import("./relink");
    const openPanel = vi.fn();
    useRelink.setState({ openPanel });

    useApp.setState({ datasets: [baseDataset()] });
    await useApp.getState().reimportDataset("d1");

    expect(importFile).not.toHaveBeenCalled();
    expect(uploadFile).not.toHaveBeenCalled();
    const status = useApp.getState().status;
    expect(status).toMatch(/permission denied/i);
    expect(status).toMatch(/restore access/i);
    expect(status).not.toMatch(/unavailable|unreachable|not found/i);
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/permission denied/i), "danger");
    expect(openPanel).not.toHaveBeenCalled();
    expect(useApp.getState().datasets[0].data).toEqual(raw);
    expect(useApp.getState().history).toHaveLength(0);
  });

  // P3.4 error-quality audit (2026-09-14). Re-import exists to OVERWRITE data
  // the user already has, so "failed" alone leaves the one question that
  // matters unanswered: is what I had still there? It is — `applyReimportMerge`
  // is the last statement of the try block, so any throw lands before the
  // store is touched — and the message now says so.
  it("a failed re-import says the dataset is unchanged, and it really is", async () => {
    const { hasDesktopShell } = await import("../lib/desktopBridge");
    vi.mocked(hasDesktopShell).mockReturnValue(false);
    vi.mocked(importFile).mockRejectedValue(new Error("unsupported format"));

    useApp.setState({ datasets: [baseDataset()] });
    await useApp.getState().reimportDataset("d1");

    expect(toast).toHaveBeenCalledWith(
      expect.stringMatching(/re-import .* failed: unsupported format — the dataset is unchanged/),
      "danger",
    );
    expect(useApp.getState().datasets[0].data).toEqual(raw);
  });
});

describe("reimportDataset — the durable peak table (audit P2.1, review round 2)", () => {
  const fittedFor = (data: DataStruct) =>
    peakTableFromFit(
      {
        peaks: [
          { center: 20, fwhm: 0.2, height: 20, bg: 1, eta: null, area: 4, status: "fitted(global)", model: "Gaussian" },
        ],
        bgCoeffs: [1, 0],
        R2: 0.99,
        rmse: 0.1,
        nPeaks: 1,
        model: "Gaussian",
      },
      {
        datasetId: "d1",
        datasetName: "sample.dat",
        method: "simultaneous" as const,
        bgDegree: 1,
        linkMode: "None",
        constrain: false,
        wavelengthA: null,
        fingerprint: peakDataFingerprint({ id: "d1", name: "sample.dat", data }),
      },
    );

  it("clears it on a COLUMN-changing re-import, exactly where fitSpec is cleared", async () => {
    vi.mocked(importFile).mockResolvedValue({
      time: [1, 2, 3],
      values: [[10, 1], [20, 2], [30, 3]],
      labels: ["m", "extra"],
      units: ["emu", ""],
      metadata: {},
    });
    // A saved fitSpec gives this dataset a downstream dependency, so the
    // reimport confirms first (see the fitSpec test above) — the user says yes.
    vi.mocked(askConfirm).mockResolvedValue(true);
    useApp.setState({
      datasets: [
        baseDataset({
          peakTable: fittedFor(raw),
          fitSpec: { model: "Linear", xKey: null, yKey: 0, params: [1, 2] },
        }),
      ],
    });

    await useApp.getState().reimportDataset("d1");

    const ds = useApp.getState().datasets[0];
    expect(ds.fitSpec).toBeUndefined();
    expect(ds.peakTable).toBeUndefined();
  });

  it("keeps it when the re-imported file is byte-identical — the fingerprint still matches", async () => {
    // A re-measure that produced the same numbers is not a reason to make the
    // user re-fit; "invalidate on any reimport" would be the lazy answer.
    vi.mocked(importFile).mockResolvedValue({ ...raw });
    const table = fittedFor(raw);
    useApp.setState({ datasets: [baseDataset({ peakTable: table })] });

    await useApp.getState().reimportDataset("d1");

    const ds = useApp.getState().datasets[0];
    expect(ds.peakTable?.peaks[0].center).toBe(20);
    expect(ds.peakTable?.provenance.fingerprint).toBe(peakDataFingerprint(ds));
  });

  it("a same-shape re-measure keeps the record but the fingerprint reports it stale", async () => {
    // Column-identical, values different: nothing CLEARS it (the column guard
    // does not fire), so the fingerprint is the only thing standing between the
    // user and a Williamson-Hall fit over peaks that are no longer there.
    vi.mocked(importFile).mockResolvedValue(fresh); // same columns, new values
    useApp.setState({ datasets: [baseDataset({ peakTable: fittedFor(raw) })] });

    await useApp.getState().reimportDataset("d1");

    const ds = useApp.getState().datasets[0];
    expect(ds.peakTable).toBeDefined();
    expect(ds.peakTable?.provenance.fingerprint).not.toBe(peakDataFingerprint(ds));
  });
});

describe("reimport: the dataset changes while its file is being read", () => {
  const doubled = (d: DataStruct): DataStruct => ({ ...d, values: d.values.map((r) => r.map((v) => v * 2)) });
  const corrections = { x_off: 0, y_off: 1 } as unknown as Dataset["corrections"];
  async function slowImport() {
    let land!: () => void;
    vi.mocked(importFile).mockReturnValue(new Promise((r) => (land = () => r(fresh))));
    const done = useApp.getState().reimportDataset("d1");
    await vi.waitUntil(() => useApp.getState().status.startsWith("re-importing"));
    return { done, land: () => land() };
  }

  it("corrections applied meanwhile are re-applied to the new file, and raw is the new file", async () => {
    vi.mocked(applyCorrectionsApi).mockImplementation(async (req) => doubled(req.dataset));
    useApp.setState({ datasets: [baseDataset()] });
    const { done, land } = await slowImport();
    useApp.setState({ datasets: [baseDataset({ raw, data: doubled(raw), corrections })] });
    land();
    await done;
    const d = useApp.getState().datasets[0];
    expect(d.corrections).toEqual(corrections);
    expect(d.raw?.values).toEqual(fresh.values);
    expect(d.data.values).toEqual(doubled(fresh).values);
    expect(useApp.getState().status).toMatch(/corrections change made while the file was read is kept/);
    expect(useApp.getState().status).not.toMatch(/replaced|Undo restores/);
  });

  it("a cell edit made meanwhile is reported, and Undo brings it back", async () => {
    useApp.setState({ datasets: [baseDataset()] });
    const { done, land } = await slowImport();
    const edited = { ...raw, values: [[99], [20], [30]] };
    useApp.setState({ datasets: [baseDataset({ data: edited })] });
    land();
    await done;
    expect(useApp.getState().datasets[0].data.values).toEqual(fresh.values);
    expect(useApp.getState().status).toMatch(/Undo restores/);
    useApp.getState().undo();
    expect(useApp.getState().datasets[0].data.values).toEqual(edited.values);
  });

  it("writes nothing when the dataset was removed meanwhile", async () => {
    useApp.setState({ datasets: [baseDataset()] });
    const { done, land } = await slowImport();
    useApp.setState({ datasets: [] });
    land();
    await done;
    expect(useApp.getState().history).toHaveLength(0);
    expect(useApp.getState().status).toMatch(/re-import failed: .*removed/);
  });
});

// In the installed app a project's sources are readable only once they are
// asked for: a file on another drive or a share is otherwise refused after the
// project is reopened.
describe("reimportDataset — desktop read access for a project's own source", () => {
  const refused = "path is outside the allowed roots (set QZ_DATA_ROOTS to widen)";

  async function desktop(): Promise<Set<string>> {
    const { hasDesktopShell, pathState, grantSourceReadPaths } = await import("../lib/desktopBridge");
    vi.mocked(hasDesktopShell).mockReturnValue(true);
    vi.mocked(pathState).mockResolvedValue("ok");
    const granted = new Set<string>();
    vi.mocked(grantSourceReadPaths).mockImplementation(async (paths) => {
      paths.forEach((p) => granted.add(p));
      return paths;
    });
    vi.mocked(importFile).mockImplementation(async (p) => {
      if (!granted.has(p)) throw new Error(refused);
      return fresh;
    });
    return granted;
  }

  it("asks for the source before reading it", async () => {
    await desktop();
    useApp.setState({ datasets: [baseDataset({ source: { kind: "path", path: "E:/run.dat" } })] });
    await useApp.getState().reimportDataset("d1");
    expect(useApp.getState().datasets[0].data.values).toEqual(fresh.values);
  });

  it("says what to do, not which environment variable, when access is not given", async () => {
    await desktop();
    const { grantSourceReadPaths } = await import("../lib/desktopBridge");
    vi.mocked(grantSourceReadPaths).mockImplementation(async () => []);
    useApp.setState({ datasets: [baseDataset()] });
    await useApp.getState().reimportDataset("d1");
    expect(useApp.getState().status).toContain("open the project file or import the file again");
    expect(useApp.getState().status).not.toContain("QZ_DATA_ROOTS");
    expect(useApp.getState().datasets[0].data).toBe(raw);
  });
});
