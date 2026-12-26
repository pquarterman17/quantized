// The graph set. It is also what the bar shows with no graph in front (a snapshot, a panel window, an empty desk), all
// of it disabled with the reason, so the bar looks the same before and after the first plot.
//
// Collapse order (barFit): the labels of Fit and Peaks, View as becomes a menu, then into More: Measure, Select, View
// as, Annotate, the axis group, Peaks. Undo, Redo, the pointer tools, Autoscale, Fit, Copy, Export and Layout stay.

import { useState, useSyncExternalStore } from "react";

import * as G from "../../lib/glyphs";
import { AUX_VIEW_HAS_OWN_EXPORT } from "../../lib/auxFigureView";
import { clipboardImageSupported, clipboardSvgSupported } from "../../lib/clipboard";
import { NEEDS_DATASET } from "../../lib/menuReasons";
import { onPrefSlotChange } from "../../lib/prefSlots";
import { quickExportLabel } from "../../lib/quickExportFormat";
import { getPlots2Mode, subscribePlots2Mode } from "../../lib/plots2Mode";
import { getPolarMapMode, subscribePolarMapMode } from "../../lib/polarMapMode";
import { isMeasureKind } from "../../lib/shapeMeasureFields";
import { SHAPE_TOOLS, toolDefFor, type ShapeDef } from "../../lib/plotToolbarDefs";
import { keyForTool, RESET_VIEW_KEY } from "../../lib/plotToolKeys";
import type { PlotTool } from "../../lib/uplotOpts";
import type { BarKind } from "../../store/actionBar";
import { useActiveDataset, useApp } from "../../store/useApp";
import { armTool, autoscaleView, setViewMode, toggleLog, toolBlock, viewMode, VIEW_CHOICES, type ViewMode } from "../../store/viewAs";
import type { ContextMenuItem } from "../overlays/contextMenuTypes";
import { shapeToolBlock, type StatPicksLike } from "../Stage/shapeToolGate";
import type { DrawShapeKind } from "../Stage/useShapeDraw";
import { stageActions } from "../Stage/stageActionsBridge";
import type { PlotStageActions } from "../Stage/usePlotStageActions";
import ActionBarRow from "./ActionBarRow";
import type { FitStep } from "./barFit";
import type { BarButtonSpec, BarGroup, BarMenuSpec } from "./barTypes";
import { fitItems } from "./fitMenu";
import { historyGroup, useLayoutGroup } from "./layoutMenu";
import { commandItem, commandState, useBarCommands } from "./useBarCommands";

const STEPS: readonly FitStep[] = [
  { id: "analyze", to: "compact" }, { id: "view", to: "compact" }, { id: "measure", to: "more" }, { id: "select", to: "more" },
  { id: "view", to: "more" }, { id: "annotate", to: "more" }, { id: "axes", to: "more" },
];
const POINTERS: readonly PlotTool[] = ["pointer", "zoom", "pan", "cursor"];
const MEASURES: readonly PlotTool[] = ["measure", "stats", "integ", "fwhm", "qfit"];
const SELECTS: readonly PlotTool[] = ["select", "lasso", "pick"];
const DRAWS = SHAPE_TOOLS.filter((t) => !isMeasureKind(t.kind) || t.kind === "scalebar");
const RULERS = SHAPE_TOOLS.filter((t) => !DRAWS.includes(t));

const NO_GRAPH: Partial<Record<BarKind, string>> = {
  snapshot: "A frozen snapshot cannot be edited: click a graph window first",
  panel: "A panel window takes no tools: click a graph window first",
};

/** Why a drawing tool cannot be used in this view, or null (the rule the stage itself enforces). */
function drawBlock(mode: ViewMode, statPicks: StatPicksLike | undefined, kind: DrawShapeKind): string | null {
  const why = shapeToolBlock(mode === "chart", mode === "polar", mode === "statistics" && (statPicks ?? {}), mode === "stacked", kind);
  return why && `${why[0].toUpperCase()}${why.slice(1)}`;
}

export default function GraphBar({ kind, title, idle = null }: { kind: BarKind; title: string; idle?: string | null }) {
  const cmd = useBarCommands();
  const quickLabel = useSyncExternalStore(onPrefSlotChange, () => quickExportLabel()); // names the format on the button
  useApp(commandState);
  useSyncExternalStore(subscribePlots2Mode, getPlots2Mode);
  const polarMap = useSyncExternalStore(subscribePolarMapMode, getPolarMapMode);
  const mode = useApp(viewMode);
  const armed = useApp((s) => s.plotTool);
  const drawing = useApp((s) => s.drawShapeKind);
  const statPicks = useApp((s) => s.statPicks);
  const xLog = useApp((s) => s.xScale === "log");
  const yLog = useApp((s) => s.yScale === "log");
  const zoomed = useApp((s) => Boolean(s.xLim || s.yLim || s.y2Lim));
  const dataset = useActiveDataset();
  const hasData = useApp((s) => s.activeId !== null);
  const setDrawShapeKind = useApp((s) => s.setDrawShapeKind);
  const layout = useLayoutGroup(cmd, kind === "plot" && hasData, idle);
  const curves = useApp((s) => s.yKeys?.length ?? (dataset?.data.labels.length ?? 0));
  const [lastDraw, setLastDraw] = useState<ShapeDef>(DRAWS[0]);

  // Why nothing on the bar applies: no windows on screen, no graph in front, or a graph with no data.
  const none = idle ?? (kind === "plot" ? (hasData ? null : NEEDS_DATASET) : (NO_GRAPH[kind] ?? (hasData ? "Click a graph window first" : NEEDS_DATASET)));
  const ownPicture = mode === "chart" || (mode === "polar" && polarMap);
  const flatOnly = none ?? (mode === "overlay" || mode === "stacked" ? null : "This view has its own axes: choose View as Overlay first");

  const tool = (id: PlotTool): BarButtonSpec => {
    const def = toolDefFor(id);
    return {
      type: "button", id, name: def?.name ?? id, desc: def?.desc, glyph: def?.glyph, shortcut: keyForTool(id) ?? undefined,
      pressed: none === null && armed === id && !drawing, off: none ?? toolBlock(mode, id), run: () => armTool(id),
    };
  };
  const row = (b: BarButtonSpec): ContextMenuItem => ({ label: b.name, run: b.run, checked: b.pressed, disabled: Boolean(b.off), title: b.off ?? undefined, shortcutLabel: b.shortcut });
  const draw = (t: ShapeDef): BarButtonSpec => ({
    type: "button", id: t.kind, name: `Draw ${t.label.toLowerCase()}`, glyph: t.glyph, desc: "Drag on the graph to draw it",
    pressed: drawing === t.kind, off: none ?? drawBlock(mode, statPicks, t.kind),
    run: () => { if (DRAWS.includes(t)) setLastDraw(t); setDrawShapeKind(t.kind); },
  });
  /** A menu of modes: its button carries the armed one's icon. */
  const modes = (id: string, name: string, desc: string, tools: readonly PlotTool[], shapes: readonly ShapeDef[] = []): BarMenuSpec => {
    const all = [...tools.map(tool), ...shapes.map((t) => ({ ...draw(t), name: t.label }))];
    const on = all.find((b) => b.pressed);
    const usable = all.some((b) => !b.off);
    return {
      type: "menu", id, name: on ? `${name}: ${on.name}` : name, desc, glyph: on?.glyph ?? all[0].glyph, pressed: on !== undefined,
      off: usable ? null : all[0].off,
      items: () => [...tools.map((t) => row(tool(t))), ...(shapes.length ? [{ separator: true } as const] : []), ...all.slice(tools.length).map(row)],
    };
  };

  const views = VIEW_CHOICES.map((v): BarButtonSpec => ({
    type: "button", id: v.mode, name: v.text, text: v.text, desc: v.desc, pressed: none === null && mode === v.mode,
    off: none ?? (v.mode === "stacked" && mode !== "stacked" && curves < 2 ? "Needs two or more curves on the graph" : null),
    run: () => setViewMode(v.mode),
  }));
  const viewText = VIEW_CHOICES.find((v) => v.mode === mode)?.text ?? "Chart";
  const scale = (axis: "x" | "y", on: boolean): BarButtonSpec => ({
    type: "button", id: `log-${axis}`, name: `Log ${axis.toUpperCase()}`, text: `Log ${axis.toUpperCase()}`, pressed: on, off: flatOnly,
    desc: on ? `Back to a linear ${axis.toUpperCase()} axis` : `Draw the ${axis.toUpperCase()} axis on a log scale`,
    run: () => toggleLog(axis),
  });
  const analyze = (labels: boolean): BarGroup["controls"] => [
    { type: "menu", id: "fit", name: "Fit", text: "Fit", desc: "Fit a model, or open a recent or suggested analysis", off: none, items: () => fitItems(cmd, dataset ?? undefined) },
    { ...cmd.button("peaks", "Find peaks…", { off: none, glyph: labels ? undefined : G.toolFwhm }), text: labels ? "Peaks" : undefined },
  ];

  const groups: BarGroup[] = [
    historyGroup(cmd),
    { id: "pointer", label: "Pointer tools", controls: POINTERS.map(tool) },
    { id: "measure", label: "Measure", controls: [modes("measure", "Measure", "Distance, slope, angle, region statistics, area and peak width", MEASURES, RULERS)] },
    { id: "select", label: "Select", controls: [modes("select", "Select", "Pick rows or points on the graph", SELECTS)] },
    {
      id: "annotate", label: "Annotate",
      controls: [{ type: "split", id: "annotate", main: draw(lastDraw), menu: { type: "menu", id: "annotate-kinds", name: "Annotate", desc: "Choose what to draw", off: none, items: () => DRAWS.map((t) => row(draw(t))) } }],
    },
    {
      id: "scale", label: "Autoscale",
      controls: [cmd.button("autoscale", "Autoscale / reset view", {
        glyph: G.actionReset, shortcut: RESET_VIEW_KEY, off: flatOnly ?? (zoomed ? null : "The view already shows everything"),
        run: autoscaleView,
      })],
    },
    { id: "axes", label: "View and axes", controls: [cmd.button("view-back", "Back to previous view", { glyph: G.actionPreviousView, off: flatOnly }), scale("x", xLog), scale("y", yLog)] },
    {
      id: "view", label: "View as", controls: views,
      compact: [{ type: "menu", id: "view-as", name: `View as: ${viewText}`, text: `${viewText}`, desc: "Overlay, stacked, polar or statistics", off: none, items: () => views.map(row) }],
    },
    { id: "analyze", label: "Analyze", controls: analyze(true), compact: analyze(false) },
  ];

  // The rows are enabled from store state alone, so a graph that has not mounted yet must say why nothing happened.
  const setStatus = useApp((s) => s.setStatus);
  const withStage = (run: (actions: PlotStageActions) => void) => {
    const actions = stageActions();
    if (actions) run(actions);
    else setStatus("The graph is still loading, try again", "warn");
  };

  const noCopy = none ?? (ownPicture ? AUX_VIEW_HAS_OWN_EXPORT : null);
  const canvasOnly = noCopy ?? (mode === "overlay" ? null : "Only for a single graph: choose View as Overlay first");
  const noImage = clipboardImageSupported() ? null : "This browser cannot copy images";
  const act = (label: string, off: string | null, run: () => void): ContextMenuItem => ({ label, run, disabled: off !== null, title: off ?? undefined });
  /** A command's row under a name of the menu's own. */
  const row2 = (id: string, label?: string): ContextMenuItem[] => {
    const a = cmd.find(id);
    return a ? [commandItem(a, label ?? a.labelFn?.() ?? a.label)] : [];
  };
  const right: BarGroup[] = [
    {
      id: "copy", label: "Copy",
      controls: [{
        type: "split", id: "copy", main: cmd.button("copy-figure", "Copy figure", { text: "Copy", glyph: G.actionCopyFigure, off: noCopy ?? noImage }),
        menu: { type: "menu", id: "copy-as", name: "Copy as", desc: "Vector, screen image or data", off: noCopy, items: () => [
          ...cmd.items(["copy-figure"]),
          act("Figure (vector)", canvasOnly ?? (clipboardSvgSupported() ? null : "This browser cannot copy vector graphics"), () => withStage((a) => a.copyFigureSvg?.())),
          act("Image (screen)", canvasOnly ?? noImage, () => withStage((a) => a.snapshot())),
          act("Data (TSV)", canvasOnly, () => withStage((a) => a.copyData())),
        ] },
      }],
    },
    {
      id: "export", label: "Export",
      controls: [{
        type: "split", id: "export", main: cmd.button("quick-export", "Quick export", { name: quickLabel, text: "Export", glyph: G.actionSavePng, off: kind === "panel" ? null : none }),
        menu: { type: "menu", id: "export-as", name: "Export as", desc: "The export window, data, page layouts and the report", off: none, items: () => [
          ...row2("quick-export"), ...cmd.items(["export-figure"]), { separator: true },
          act("Screen picture as PNG", canvasOnly, () => withStage((a) => a.savePng())), { separator: true },
          ...cmd.items(["export-data", "figure-page", "send-figure-to-report"]),
        ] },
      }],
    },
    layout,
  ];
  return <ActionBarRow title={title} groups={groups} right={right} steps={STEPS} idle={idle !== null} />;
}
