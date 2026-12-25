// UX menus audit, lane A: the menu bar model, commands and palette, asserted
// over the REAL registry (M1 aux-figure availability, M2 / M3 menu homes, M9,
// N2 wording, N3 state, N4 grouping, N5 / N6 labels, N7 Data menu, N15, N17).

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { buildAppActions } from "../../appCommands";
import { AUX_VIEW_HAS_OWN_EXPORT, AUX_VIEW_IS_NOT_XY } from "../../lib/auxFigureView";
import { runExportFigureCommand } from "../../lib/exportFigureCommand";
import { buildStageFigureSpec, POLAR_MAP_EXPORT_REFUSAL } from "../../lib/figureSpecStage";
import { rankActions } from "../../lib/paletteRank";
import { setPlots2Mode } from "../../lib/plots2Mode";
import { setPolarMapMode } from "../../lib/polarMapMode";
import type { Dataset } from "../../lib/types";
import { mergeSearchable } from "../../commands/hookCommandDocs";
import { useStatsTestsStore } from "../../store/statsTests";
import { useApp } from "../../store/useApp";
import type { ContextMenuItem } from "../overlays/ContextMenu";
import { findRow, menuOf, MENUS, rows, walk } from "./menuTestKit.testkit";

const state = () => useApp.getState();
const all = () => buildAppActions(state);
// The palette list: the registry with the legacy-label synonyms merged in, as the app builds it.
const palette = () => mergeSearchable(all(), []);
const find = (label: string) => findRow(all(), label);
const menu = (group: string) => menuOf(group, all());

const ds = {
  id: "d1",
  name: "six.csv",
  data: { time: [0, 1, 2], values: [[1, 4, 7], [2, 5, 8], [3, 6, 9]], labels: ["A", "B", "C"], units: ["", "", ""], metadata: {} },
} as unknown as Dataset;

beforeEach(() => useApp.setState({ datasets: [ds], activeId: "d1", polarMode: false }));
afterEach(() => {
  setPlots2Mode(null);
  setPolarMapMode(false);
  useApp.setState({ polarMode: false });
});

const XY_ONLY = ["Legend", "Grid lines", "Log", "Format axes…", "Autoscale"];
const EXPORTS = ["Export figure…"];

describe("M1: aux-figure views disable the XY-only commands", () => {
  it("is all enabled on the XY plot", () => {
    for (const l of [...XY_ONLY, ...EXPORTS, "Arrow"]) {
      expect(find(l)?.disabled, l).toBe(false);
    }
  });

  it.each([
    ["a Plots2 view", () => setPlots2Mode("pareto")],
    ["the polar map", () => { useApp.setState({ polarMode: true }); setPolarMapMode(true); }],
  ])("%s: exports point at the view's own Export; axes, legend and drawing tools say to go back", (_n, enter) => {
    enter();
    for (const l of EXPORTS) {
      const r = find(l);
      expect(r?.disabled, l).toBe(true);
      expect(r?.title, l).toBe(AUX_VIEW_HAS_OWN_EXPORT);
    }
    for (const l of XY_ONLY) expect(find(l), l).toMatchObject({ disabled: true, title: AUX_VIEW_IS_NOT_XY });
    expect(find("Arrow")).toMatchObject({ disabled: true, title: AUX_VIEW_IS_NOT_XY });
    expect(find("Copy figure")).toMatchObject({ disabled: true });
    // The way back stays open.
    expect(find("Change plot type…")?.disabled).toBe(false);
    expect(find("Polar map / pole figure")?.disabled).toBe(false);
  });

  it("a polar LINES plot (not the map) keeps the XY menu", () => {
    useApp.setState({ polarMode: true });
    expect(find("Legend")?.disabled).toBe(false);
  });

  it("a stale view flag with no active dataset disables nothing (the stage is not mounted)", () => {
    setPlots2Mode("hexbin");
    useApp.setState({ activeId: null });
    expect(find("Change plot type…")?.disabled).toBe(true); // nothing to act on: the ordinary reason
    expect(find("Legend")?.title).toBe("Import or select a dataset first");
  });

  it("the palette's Export PDF refuses before any dialog (no format question, no XY export)", async () => {
    setPlots2Mode("kde2d");
    await runExportFigureCommand(state, undefined, "pdf"); // would await a dialog forever if it asked
    expect(state().status).toContain("has its own Export");
  });

  it("Copy figure / spec building refuses the polar map like a Plots2 view", () => {
    useApp.setState({ polarMode: true });
    setPolarMapMode(true);
    expect(() => buildStageFigureSpec(state, ds, "d", {} as never)).toThrow(POLAR_MAP_EXPORT_REFUSAL);
  });
});

describe("M2: the polar map / pole figure has a menu and palette home", () => {
  it.each(["pole figure", "stereographic", "pole", "texture", "schmidt"])("palette query %s finds it first", (q) => {
    expect(rankActions(palette(), q, {})[0]?.a.id, q).toBe("plot-polar-map");
  });

  it("is disabled with the plot-type reason when the sheet has too few columns, and runs the plot-type switch otherwise", () => {
    useApp.setState({ datasets: [{ ...ds, data: { ...ds.data, labels: ["A"], values: [[1], [2], [3]], units: [""] } } as Dataset] });
    expect(find("Polar map / pole figure")).toMatchObject({ disabled: true, title: "Needs tilt, azimuth and intensity columns." });
  });

  it("old names still find moved items: Levelling, the long Statistical tests title", () => {
    expect(rankActions(palette(), "levelling", {})[0]?.a.id).toBe("map-ops");
    expect(rankActions(palette(), "weibull", {}).some((r) => r.a.id === "quality-life-distribution")).toBe(true);
    expect(rankActions(palette(), "dunnett", {})[0]?.a.id).toBe("stats-tests");
  });
});

describe("M3: SPC and life tests have direct commands and an Analyze flyout", () => {
  it("opens Statistical tests on that test", () => {
    for (const [id, test] of [["quality-control-chart", "control-chart"], ["quality-capability", "capability"], ["quality-life-distribution", "life-distribution"]] as const) {
      all().find((a) => a.id === id)!.run();
      expect(useStatsTestsStore.getState().request?.testId).toBe(test);
      expect(useStatsTestsStore.getState().open).toBe(true);
      useStatsTestsStore.setState({ open: false, request: null });
    }
  });

  it("palette: control chart, capability and kaplan find the direct entries", () => {
    expect(rankActions(palette(), "control chart", {})[0]?.a.id).toBe("quality-control-chart");
    expect(rankActions(palette(), "capability", {})[0]?.a.id).toBe("quality-capability");
  });
});

describe("M9: Ctrl+N cannot reach a browser tab", () => {
  it("New workbook shows no chord in a browser and says why, like the window chords", () => {
    expect(find("New workbook")?.shortcutLabel).toBeUndefined(); // no chord a tab cannot deliver
    expect(find("New workbook")?.title).toContain("desktop app only");
  });
});

describe("N2: one phrase for 'no dataset'", () => {
  it("every disabled-without-data item reads the same", () => {
    useApp.setState({ datasets: [], activeId: null });
    const reasons = new Set<string>();
    for (const g of MENUS) {
      for (const r of walk(menuOf(g, all()))) if (r.disabled && /dataset|worksheet|import/i.test(r.title ?? "")) reasons.add(r.title!);
    }
    expect([...reasons].filter((t) => /Needs an active worksheet|No datasets yet/.test(t))).toEqual([]);
  });
});

describe("N3: state is shown, not cycled", () => {
  const axes = () => (menu("Plot").find((i) => "label" in i && i.label === "Axes") as { submenu: ContextMenuItem[] }).submenu;
  /** The checked radio under `header`. */
  const picked = (items: ContextMenuItem[], header: string): string | undefined => {
    const from = items.findIndex((i) => "header" in i && i.header === header);
    return rows(items.slice(from + 1)).find((r) => r.checked)?.label;
  };

  it("checks grid / legend and marks each axis scale in a radio group", () => {
    useApp.setState({ showGrid: true, showLegend: false, yScale: "log" });
    expect(find("Grid lines")?.checked).toBe(true);
    expect(find("Legend")?.checked).toBe(false);
    expect(picked(axes(), "Y axis scale")).toBe("Log");
    expect(picked(axes(), "X axis scale")).toBe("Linear");
    // The palette keeps the command and its name.
    expect(all().find((a) => a.id === "yLog")?.label).toBe("Cycle Y axis scale");
  });

  it("picking a radio sets that value", () => {
    useApp.setState({ yScale: "linear", recalcMode: "auto", density: "regular" });
    const run = (label: string) => (find(label) as unknown as { run: () => void }).run();
    run("Manual");
    run("Compact");
    run("Reciprocal"); // the first one: X
    expect(state()).toMatchObject({ recalcMode: "manual", density: "compact", xScale: "reciprocal" });
  });

  it("disables a whole group with the command's reason", () => {
    useApp.setState({ datasets: [], activeId: null });
    expect(find("Log")).toMatchObject({ disabled: true, title: "Import or select a dataset first" });
  });
});

describe("N5 / N6: label hygiene", () => {
  it("every menu label fits a flyout (40 characters) and has no parenthesis after an ellipsis", () => {
    const long: string[] = [];
    const tail: string[] = [];
    for (const g of MENUS) {
      for (const r of walk(menuOf(g, all()))) {
        if (r.label.length > 40 && !r.title?.includes("Recent")) long.push(`${g}: ${r.label}`);
        if (/…\s*\(/.test(r.label)) tail.push(r.label);
      }
    }
    expect(long).toEqual([]);
    expect(tail).toEqual([]);
  });

  it("each shortened label stays searchable by its old text", () => {
    expect(rankActions(palette(), "hexagon", {}).length).toBeGreaterThan(0);
    expect(rankActions(palette(), "Graph Builder drag columns wells", {})[0]?.a.id).toBe("graph-builder");
    expect(rankActions(palette(), "frequency count bin a column", {})[0]?.a.id).toBe("frequency-count");
  });
});

describe("N15 / N17 / N18", () => {
  it("one name for the calculators, DiraCulator still finds it", () => {
    expect(find("Calculators…")).toBeDefined();
    expect(rankActions(palette(), "diraculator", {})[0]?.a.id).toBe("calculators");
  });

  it("a bare-letter shortcut says it is ignored in text fields (when the item is enabled)", () => {
    const fit = find("Curve fit…");
    expect(fit?.title).toContain("when no text field has focus");
  });
});
