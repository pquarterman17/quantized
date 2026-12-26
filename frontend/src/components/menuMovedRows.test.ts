// GUI_REDESIGN_PLAN 3.3: the rows that left a right-click menu, and where each
// lives now. Every command must still be reachable: from the menu bar or the
// command palette (a command id), from the palette's entries for the active
// dataset (the dataset registry), from another object's menu, or from the
// object's dialog. Each row of the table is checked against the real thing.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { buildAppActions } from "../appCommands";
import { datasetActions } from "../lib/datasetContextActions";
import { resolveLabel, type DatasetActionTarget } from "../lib/contextActions";
import { buildPlotMenu } from "../lib/plotMenu";
import { useApp } from "../store/useApp";
import { deep, fullCtx, series } from "../test/plotMenuCtx";
import { legendBoxMenu } from "./Stage/plotmenu/legendMenu";

const SRC = dirname(dirname(fileURLToPath(import.meta.url)));
const inSource = (file: string, text: string) => readFileSync(join(SRC, file), "utf8").includes(text);

type Home =
  | { command: string } // menu bar / command palette
  | { palette: string } // the palette's "Active dataset" entry
  | { menu: "area" | "curve" | "axis" | "legend"; label: string }
  | { dialog: [string, string] }; // a source file of the object's dialog, and the control's text

/** [menu it left, the row, where it is now] */
const MOVED: readonly [string, string, Home][] = [
  ["library row", "Move up", { palette: "dataset.moveUp" }],
  ["library row", "Move down", { palette: "dataset.moveDown" }],
  ["library multi", "Separate N selected into new workbook…", { palette: "dataset.separate" }],
  ["library multi", "Apply corrections to N selected", { palette: "dataset.applyCorrectionsSelected" }],
  ["library multi", "Combine scans…", { command: "combine-scans" }],
  ["library multi", "Metadata to factors…", { command: "meta-factors" }],
  ["plot area", "X / Y / Y2 scale", { menu: "axis", label: "Log" }],
  ["plot area", "Autoscale X / Y / Y2", { menu: "axis", label: "Autoscale this axis" }],
  ["plot area", "Set X / Y / Y2 limits…", { menu: "axis", label: "Set limits…" }],
  ["plot area", "X / Y axis settings…", { command: "axis-dialog" }],
  ["plot area", "Link X / Y axis with…", { menu: "axis", label: "Link with…" }],
  ["plot area", "Legend position", { menu: "legend", label: "Top-left" }],
  ["plot area", "Static (Origin) legend", { menu: "legend", label: "Leave out hidden curves" }],
  ["plot area", "Peak / FWHM tool", { command: "tool-fwhm" }],
  ["plot area", "Gadget (fit/stats/FFT/cursors)", { command: "tool-qfit" }],
  ["plot area", "Measure (Δx, Δy)", { command: "tool-measure" }],
  ["plot area", "Save as PNG", { command: "export-png" }],
  ["plot area", "Layer contents…", { menu: "area", label: "Graph data…" }],
  ["curve", "every graph command", { menu: "area", label: "Copy figure" }],
  ["curve", "Color ▸ Custom…", { menu: "curve", label: "Format curve…" }],
  ["curve", "Width ▸ 1 / 2 / 3 pt", { dialog: ["components/overlays/figuredialogs/PlotDetailsDialog.tsx", "Width"] }],
  ["curve", "Move to left / right Y axis", { menu: "curve", label: "Right Y axis" }],
  ["curve", "Draw order", { menu: "curve", label: "Bring to front" }],
  ["legend row", "Properties… (the legend's)", { command: "legend-format" }],
];

const target = (): DatasetActionTarget => {
  const d = { id: "a", name: "a", data: { time: [0], values: [[1]], labels: ["A"], units: [""], metadata: {} }, corrections: { xOffset: 1 } };
  useApp.setState({ datasets: [d, { ...d, id: "b" }] as never, activeId: "a", selectedIds: ["a", "b"] });
  return { dataset: d as never, active: true, selected: true, selectedIds: ["a", "b"], canMoveUp: true, canMoveDown: true, onRename: vi.fn(), onAddTag: vi.fn() };
};

const MENUS = {
  area: () => deep(buildPlotMenu(fullCtx())),
  curve: () => deep(buildPlotMenu(fullCtx({ series: series() }))),
  axis: () => deep(buildPlotMenu(fullCtx({ zone: "x" }))),
  legend: () => deep(legendBoxMenu({ legendPos: "ne", legendStatic: false, setLegendPos: vi.fn(), setLegendStatic: vi.fn(), hide: vi.fn(), format: vi.fn() })),
};

beforeEach(() => {
  useApp.setState({ datasets: [], activeId: null, selectedIds: [] });
});

describe("rows that left a context menu are still reachable", () => {
  it.each(MOVED)("%s: %s", (_menu, _row, home) => {
    if ("command" in home) {
      expect(buildAppActions(useApp.getState).map((a) => a.id)).toContain(home.command);
    } else if ("palette" in home) {
      const t = target();
      const a = datasetActions.find((x) => x.id === home.palette);
      expect(a, home.palette).toBeDefined();
      expect(a!.hidden?.(t) ?? false, resolveLabel(a!, t)).toBe(false);
    } else if ("menu" in home) {
      expect(MENUS[home.menu]()).toContain(home.label);
    } else {
      expect(inSource(...home.dialog)).toBe(true);
    }
  });
});
