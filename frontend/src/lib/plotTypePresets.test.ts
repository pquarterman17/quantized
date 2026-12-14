// Plan item 39: every variant preset equals "choose the parent tile, then set
// the options by hand" through the real store setters, in one undo step.

import { beforeEach, describe, expect, it } from "vitest";

import { setStatMarks, setStatPicks } from "../store/statLevelOptions";
import { useApp } from "../store/useApp";
import { applyPlotPreset, applyPlotType } from "./figureDialogActions";
import * as GLYPHS from "./glyphs";
import { defaultPlotView } from "./plotview";
import { FAMILY_VISIBLE, presetFamilies } from "./plotPresetFamilies";
import { PLOT_PRESETS, plotPresetUnavailable, presetsFor, type PlotPresetId } from "./plotTypePresets";
import { PLOT_TYPES, plotTypeGroups } from "./plotTypes";
import type { Dataset } from "./types";

const ds = (labels: string[]): Dataset => ({
  id: "d",
  name: "d.csv",
  data: { time: [0, 1, 2], values: [[1, 2, 3], [2, 3, 4], [3, 4, 5]].map((r) => r.slice(0, labels.length)), labels, units: labels.map(() => ""), metadata: {} },
});
const app = useApp.getState;

function reset(d: Dataset = ds(["A", "B", "C"])) {
  useApp.setState({ ...defaultPlotView(), datasets: [d], activeId: "d", history: [], future: [], status: "" });
}
const figureState = () => {
  const s = app();
  return { seriesStyles: s.seriesStyles, statMode: s.statMode, polarMode: s.polarMode, statPicks: s.statPicks, statMarks: s.statMarks, y2Keys: s.y2Keys, stageTab: s.stageTab };
};

/** The by-hand route: the parent tile, then each option through its setter. */
const BY_HAND: Record<PlotPresetId, () => void> = {
  stepLine: () => { applyPlotType("line"); for (const ch of [0, 1, 2]) app().setSeriesStyle(ch, { step: "post" }); },
  lineSymbolBand: () => { applyPlotType("lineSymbol"); for (const ch of [0, 1, 2]) app().setSeriesStyle(ch, { errorBar: { band: true } }); },
  splineSymbol: () => { applyPlotType("lineSymbol"); for (const ch of [0, 1, 2]) app().setSeriesStyle(ch, { connect: "spline" }); },
  scatterDropLines: () => { applyPlotType("scatter"); for (const ch of [0, 1, 2]) app().setSeriesStyle(ch, { dropLines: "x" }); },
  stackedPercent: () => { applyPlotType("stackedColumn"); setStatPicks((p) => ({ ...p, barPercent: true })); },
  boxPoints: () => { applyPlotType("box"); setStatMarks("box", { points: "all" }); },
  boxMean: () => { applyPlotType("box"); setStatMarks("box", { summary: "mean", errorBars: "sd" }); },
  violinPoints: () => { applyPlotType("violin"); setStatMarks("violin", { points: "all" }); },
  violinMedian: () => { applyPlotType("violin"); setStatMarks("violin", { summary: "median" }); },
  histogramFit: () => { applyPlotType("histogram"); setStatPicks((p) => ({ ...p, fit: "norm" })); },
  cdfBand: () => { applyPlotType("cdf"); setStatPicks((p) => ({ ...p, cdfBand: true })); },
  cdfPlain: () => { applyPlotType("cdf"); setStatPicks((p) => ({ ...p, cdfBand: false, rug: {} })); },
  cdfRug: () => { applyPlotType("cdf"); setStatPicks((p) => ({ ...p, rug: { on: true } })); },
  marginalBox: () => { applyPlotType("marginal"); setStatPicks((p) => ({ ...p, marginal: "box" })); },
  marginalRug: () => { applyPlotType("marginal"); setStatPicks((p) => ({ ...p, marginal: "rug" })); },
  ridgeOverlap: () => { applyPlotType("ridgeline"); setStatPicks((p) => ({ ...p, ridgeOverlap: 2 })); },
  splitViolin: () => { applyPlotType("sideViolin"); setStatPicks((p) => ({ ...p, violinSide: "split" })); },
  pairedCi: () => { applyPlotType("paired"); setStatPicks((p) => ({ ...p, pairedCi: true })); },
  lollipopSorted: () => { applyPlotType("lollipop"); setStatPicks((p) => ({ ...p, lollipopSort: "desc" })); },
  stackedHist: () => { applyPlotType("histogram"); setStatPicks((p) => ({ ...p, histStack: true, histCols: [1, 2] })); },
  violinMarks: () => { applyPlotType("sideViolin"); setStatPicks((p) => ({ ...p, violinMarks: "both" })); },
  raincloud: () => { applyPlotType("sideViolin"); setStatPicks((p) => ({ ...p, violinRain: true })); },
  pairedDirection: () => { applyPlotType("paired"); setStatPicks((p) => ({ ...p, pairedDirection: true })); },
  dotChart: () => { applyPlotType("lollipop"); setStatPicks((p) => ({ ...p, lollipopHoriz: true })); },
  sideHist: () => { applyPlotType("histogram"); setStatPicks((p) => ({ ...p, histSide: true, histCols: [1, 2] })); },
  percentHist: () => { applyPlotType("histogram"); setStatPicks((p) => ({ ...p, histStack: true, histPercent: true, histCols: [1, 2] })); },
  ridgeEach: () => { applyPlotType("ridgeline"); setStatPicks((p) => ({ ...p, ridgeEach: true })); },
  ridgeBwWide: () => { applyPlotType("ridgeline"); setStatPicks((p) => ({ ...p, ridgeBw: "0.6" })); },
  ridgeBwNarrow: () => { applyPlotType("ridgeline"); setStatPicks((p) => ({ ...p, ridgeBw: "0.15" })); },
};

beforeEach(() => reset());

describe("variant presets", () => {
  // The old "at most 20 presets" cap kept the single Variants row from growing without
  // bound. Families (lib/plotPresetFamilies.ts) bound what is SHOWN instead: no family
  // lists more than FAMILY_VISIBLE tiles before its fold (also pinned through the
  // rendered gallery in PlotPresetRow.test.tsx).
  it("ships presets with no total cap, each under a real parent, with a registered unique glyph", () => {
    expect(PLOT_PRESETS.length).toBeGreaterThanOrEqual(8);
    const registry = new Set<string>(Object.values(GLYPHS));
    const ids = new Set(PLOT_TYPES.map((t) => t.id));
    const glyphs = [...PLOT_TYPES.map((t) => t.glyph), ...PLOT_PRESETS.map((p) => p.glyph)];
    expect(new Set(glyphs).size).toBe(glyphs.length);
    for (const p of PLOT_PRESETS) {
      expect(ids.has(p.parent), p.id).toBe(true);
      expect(registry.has(p.glyph), p.id).toBe(true);
      expect(p.description.length, p.id).toBeGreaterThan(10);
    }
    expect(new Set(PLOT_PRESETS.map((p) => p.id)).size).toBe(PLOT_PRESETS.length);
    expect(new Set(PLOT_PRESETS.map((p) => p.label)).size).toBe(PLOT_PRESETS.length);
  });

  it("every family shows at most FAMILY_VISIBLE tiles before its fold, and the fold holds the rest in order", () => {
    for (const g of plotTypeGroups()) {
      for (const f of presetFamilies(g.types.map((t) => t.id))) {
        const shown = f.presets.slice(0, FAMILY_VISIBLE);
        expect(shown.length, f.label).toBeLessThanOrEqual(FAMILY_VISIBLE);
        expect(f.presets.map((p) => p.id), f.label).toEqual(PLOT_PRESETS.filter((p) => p.parent === f.parent).map((p) => p.id));
        expect(f.label).toBe(PLOT_TYPES.find((t) => t.id === f.parent)!.label);
      }
    }
  });

  it("every preset is reachable from some gallery group", () => {
    const shown = plotTypeGroups().flatMap((g) => presetsFor(g.types.map((t) => t.id)).map((p) => p.id));
    expect([...shown].sort()).toEqual(PLOT_PRESETS.map((p) => p.id).sort());
  });

  for (const p of PLOT_PRESETS) {
    it(`${p.id}: equals the ${p.parent} tile plus the options set by hand`, () => {
      applyPlotPreset(p.id);
      const viaPreset = figureState();
      reset();
      BY_HAND[p.id]();
      expect(viaPreset).toEqual(figureState());
    });

    it(`${p.id}: is exactly one undo step`, () => {
      const before = figureState();
      applyPlotPreset(p.id);
      expect(app().history).toHaveLength(1);
      app().undo();
      expect(figureState()).toEqual(before);
    });
  }

  it("the stacked histogram tile bins every other plotted column, so it stacks at once", () => {
    applyPlotPreset("stackedHist");
    expect(app().statPicks).toMatchObject({ mode: "histogram", histStack: true, histCols: [1, 2] });
    expect(app().status).toBe("plot type: Stacked histogram");
  });

  it("the side-by-side histogram tile bins the other plotted columns and clusters them, never stacked", () => {
    applyPlotPreset("stackedHist");
    applyPlotPreset("sideHist");
    expect(app().statPicks).toMatchObject({ mode: "histogram", histSide: true, histCols: [1, 2] });
    expect(app().statPicks.histStack).toBeUndefined();
    expect(app().status).toBe("plot type: Side by side histogram");
    applyPlotPreset("stackedHist");
    expect(app().statPicks).toMatchObject({ histStack: true });
    expect(app().statPicks.histSide).toBeUndefined(); // the stacked tile leaves no side flag behind
  });

  it("the 100% stacked histogram tile stacks the other columns and scales each bin", () => {
    applyPlotPreset("percentHist");
    expect(app().statPicks).toMatchObject({ mode: "histogram", histStack: true, histPercent: true, histCols: [1, 2] });
    expect(app().status).toBe("plot type: 100% stacked histogram");
    reset(ds(["A"]));
    applyPlotPreset("percentHist");
    expect(app().status).toMatch(/100% stacked histogram needs two or more plotted Y columns/);
  });

  it("a ridgeline preset resets its siblings' options to the seeded defaults, never drops them", () => {
    applyPlotPreset("ridgeBwNarrow");
    applyPlotPreset("ridgeEach");
    expect(app().statPicks).toMatchObject({ mode: "ridgeline", ridgeEach: true, ridgeBw: "scott", ridgeOverlap: 1 });
    applyPlotPreset("ridgeBwWide");
    expect(app().statPicks).toMatchObject({ ridgeBw: "0.6", ridgeOverlap: 1 });
    expect(app().statPicks.ridgeEach).toBeUndefined();
    applyPlotPreset("ridgeOverlap");
    expect(app().statPicks).toMatchObject({ ridgeOverlap: 2, ridgeBw: "scott" });
  });

  it("with one plotted column the stacked histogram tile says it has nothing to stack", () => {
    reset(ds(["A"]));
    applyPlotPreset("stackedHist");
    expect(app().statPicks.histStack).toBe(true);
    expect(app().statPicks.histCols).toBeUndefined();
    expect(app().status).toMatch(/two or more plotted Y columns/);
  });

  it("a preset differs from its bare parent type", () => {
    for (const p of PLOT_PRESETS) {
      reset();
      applyPlotType(p.parent);
      const bare = figureState();
      reset();
      applyPlotPreset(p.id);
      expect(figureState(), p.id).not.toEqual(bare);
    }
  });

  it("switching between XY presets never leaves the sibling's option on", () => {
    applyPlotPreset("splineSymbol");
    applyPlotPreset("lineSymbolBand");
    expect(app().seriesStyles[0]?.connect).toBeUndefined();
    expect(app().seriesStyles[0]?.errorBar?.band).toBe(true);
    applyPlotPreset("scatterDropLines");
    expect(app().seriesStyles[0]?.errorBar).toBeUndefined();
    expect(app().seriesStyles[0]?.dropLines).toBe("x");
  });

  it("a preset gives the same result from any sibling preset's state, in every family", () => {
    const families = [...new Set(PLOT_PRESETS.map((p) => p.parent))];
    for (const parent of families) {
      const sibs = PLOT_PRESETS.filter((p) => p.parent === parent);
      for (const p of sibs) {
        reset();
        applyPlotPreset(p.id);
        const clean = figureState();
        for (const q of sibs) {
          reset();
          applyPlotPreset(q.id);
          applyPlotPreset(p.id);
          expect(figureState(), `${p.id} after ${q.id}`).toEqual(clean);
        }
      }
    }
  });

  it("CDF + rug drops the band an earlier CDF + 95% band ticked, and the reverse", () => {
    applyPlotPreset("cdfBand");
    applyPlotPreset("cdfRug");
    expect(app().statPicks.cdfBand).toBeUndefined();
    expect(app().statPicks.rug).toEqual({ on: true });
    applyPlotPreset("cdfBand");
    expect(app().statPicks.cdfBand).toBe(true);
    expect(app().statPicks.rug).toBeUndefined();
  });

  it("keeps the user's other style fields and the marks of other modes", () => {
    useApp.setState({ seriesStyles: { 0: { color: "#123456", errorBar: { cap: 4 } } }, statMarks: { strip: { points: "none" } } });
    applyPlotPreset("lineSymbolBand");
    expect(app().seriesStyles[0]).toMatchObject({ color: "#123456", errorBar: { cap: 4, band: true } });
    applyPlotPreset("boxPoints");
    expect(app().statMarks).toEqual({ strip: { points: "none" }, box: { points: "all" } });
  });

  it("is unavailable exactly when its parent is, and applying then does nothing", () => {
    expect(plotPresetUnavailable("violinPoints", null)).toMatch(/Select a dataset/);
    expect(plotPresetUnavailable("violinPoints", ds(["A"]))).toBeNull();
    reset();
    useApp.setState({ activeId: null });
    applyPlotPreset("boxPoints");
    expect(app().history).toHaveLength(0);
    expect(app().statMode).toBe(false);
  });
});
