// The floating glass tool-dock over the plot: tool picker (pointer/zoom/pan/
// cursor/measure/stats/select) + region-analysis tools (integrate/FWHM/
// gadget) + the shape-annotation flyout + whole-plot view actions (reset/
// smart-scale/save-PNG/copy-data/publication-copy) + alternate render modes (stack/
// inset/polar/stats). Reads the tool + mode flags from the store; the view
// actions close over the live uPlot instance in PlotStage, so they come in
// as props. Extracted from PlotStage to keep that component lean.
//
// GUI_INTERACTION_PLAN #7 (plot-toolbar legibility): every button now carries
// an aria-label (+ aria-pressed for toggle/tool-select buttons) and a rich
// [data-tip]/[data-tip-desc]/[data-tip-key] tooltip (TooltipLayer) instead of
// a bare `title`. Buttons are organized into six named groups (Navigate/
// Inspect/Analyze/Annotate/View/Export, PlotToolbarGroup) with a subtle
// uppercase caption — chosen over turning any group into a flyout because
// every button here is already one click away, and staying that way
// (pointer/zoom/pan/autoscale are the most-used) mattered more than shaving a
// few more px off the dock. The caption's visibility is the one bit of new
// persisted state (store/prefs.ts's toolbarPrefsSlot — NOT
// store/useApp.ts, which has zero ratchet headroom), toggled from the "…"
// flyout at the end of the dock. Two buttons are disabled-with-reason off
// real state: Reset view when there's nothing to reset (mirrors the "A" key's
// own no-op guard in useGlobalShortcuts.ts), and Copy figure when the browser
// has no Clipboard image API (the exact condition usePlotStageActions'
// publication-copy command would be unable to write its PNG fallback).
//
// GUI audit P1: when the stage is narrower than the dock (125% scaling, a
// default Graph Window, a narrow window) the groups before Export collapse into
// the "⋯" menu, last first, instead of being clipped (plotToolbarOverflow.ts).

import Icon from "../../lib/Icon";
import { CHEVRON_DOWN, MORE } from "../../lib/glyphPaths";
import ToolbarIcon from "./ToolbarIcons";
import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";

import { loadToolPlugins, toolPlugins } from "../../lib/axisExtrasHook";
import { clipboardImageSupported } from "../../lib/clipboard";
import { keyForTool, RESET_VIEW_KEY } from "../../lib/plotToolKeys";
import { TURNED_TOOL_NOTE, TURNED_TOOLS, turnedOf } from "../../lib/uplotOrient";
import {
  ANALYZE_TOOLS,
  COPY_DATA,
  COPY_FIGURE,
  INSET_MODE,
  INSPECT_TOOLS,
  NAVIGATE_TOOLS,
  POLAR_MODE,
  RESET_VIEW,
  SAVE_PNG,
  SHAPE_TOOLS,
  SMART_SCALE,
  SNAPSHOT_WINDOW,
  STACK_MODE,
  STAT_MODE,
  type ActionDef,
  type ToolDef,
} from "../../lib/plotToolbarDefs";
import { stackLayoutOn } from "../../store/plotViewSettings";
import { toolbarPrefsSlot } from "../../store/prefs";
import { useApp } from "../../store/useApp";
import ContextMenu, { type ContextMenuItem } from "../overlays/ContextMenuLazy";
import { useToolGroupFit } from "./plotToolbarOverflow";
import { usePublishDockClearance } from "./useDockClearance";
import ExportAsButton from "./ExportAsButton";
import PlotToolbarGroup from "./PlotToolbarGroup";
import { useRovingToolbar } from "./useRovingToolbar";

const TURNED_OFF = { disabled: true, disabledReason: TURNED_TOOL_NOTE }; // not available on a turned plot

interface Props {
  onReset: () => void;
  onSmartScale: () => void;
  onSavePng: () => void;
  onCopyData: () => void;
  onCopyFigure: () => void;
  /** Item 11: freeze the current plot into a static in-app compare window
   *  (the toolbar's in-app counterpart to the ⎘ Copy figure clipboard copy). */
  onSnapshotWindow: () => void;
}

interface BtnSpec {
  glyph: string;
  name: string;
  desc: string;
  shortcut?: string | null;
  /** undefined = plain action (no aria-pressed); boolean = a toggle/tool-
   *  select button's current state. */
  active?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  onClick: () => void;
}

const LASSO_STACK_NOTE = "Lasso mask and Pick work on a single graph only";
const SINGLE_GRAPH_TOOLS: readonly string[] = ["lasso", "pick"];

function ToolButton({ glyph, name, desc, shortcut, active, disabled, disabledReason, onClick }: BtnSpec) {
  const reason = disabled && disabledReason ? disabledReason : undefined;
  const reasonId = useId();
  // A disabled button is not a Tab stop, so its reason is also linked as the
  // description (hidden text: the tooltip still shows it visually).
  return (
    <>
      <button
        className={`qzk-tool-btn${active ? " active" : ""}`}
        aria-label={name}
        aria-pressed={active}
        aria-describedby={reason ? reasonId : undefined}
        disabled={disabled}
        data-tip={name}
        data-tip-desc={reason ?? desc}
        data-tip-key={shortcut ?? undefined}
        onClick={onClick}
      >
        <ToolbarIcon glyph={glyph} />
      </button>
      {reason && (
        <span id={reasonId} hidden>
          {reason}
        </span>
      )}
    </>
  );
}

export default function PlotToolbar({
  onReset,
  onSmartScale,
  onSavePng,
  onCopyData,
  onCopyFigure,
  onSnapshotWindow,
}: Props) {
  const tool = useApp((s) => s.plotTool);
  // A horizontal bar graph turns the plot: pointer-driven tools are off (uplotOrient).
  const turned = useApp(turnedOf);
  const setPlotTool = useApp((s) => s.setPlotTool);
  const setStatus = useApp((s) => s.setStatus);
  // S1 (a): ON whenever a multi-panel layout is engaged, not just `stackMode`.
  const stackOn = useApp(stackLayoutOn);
  const toggleStackLayout = useApp((s) => s.toggleStackLayout);
  const insetMode = useApp((s) => s.insetMode);
  const setInsetMode = useApp((s) => s.setInsetMode);
  const polarMode = useApp((s) => s.polarMode);
  const setPolarMode = useApp((s) => s.setPolarMode);
  const statMode = useApp((s) => s.statMode);
  const setStatMode = useApp((s) => s.setStatMode);
  const drawShapeKind = useApp((s) => s.drawShapeKind);
  const setDrawShapeKind = useApp((s) => s.setDrawShapeKind);
  const xLim = useApp((s) => s.xLim);
  const yLim = useApp((s) => s.yLim);
  const [shapeFlyout, setShapeFlyout] = useState<{ x: number; y: number } | null>(null);
  const [lastShapeKind, setLastShapeKind] = useState(SHAPE_TOOLS[0].kind);
  const [optsFlyout, setOptsFlyout] = useState<{ x: number; y: number } | null>(null);
  // The slot hook: Preferences ▸ Plot toggles the same bit, and this follows it.
  const toolbarPrefs = toolbarPrefsSlot.use();
  const { showGroupLabels } = toolbarPrefs;
  // Preferences ▸ Plot ▸ Toolbar button labels: the lazy lib/plotToolbarLabels.ts puts the captions on (bundle budget).
  const wantLabels = Boolean(toolbarPrefs.showButtonLabels);
  const [labelsOn, setLabelsOn] = useState(false);
  const shapeBtnRef = useRef<HTMLButtonElement>(null);
  const optsBtnRef = useRef<HTMLButtonElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  // The tool plugins are a lazy chunk (bundle diet slice 27, lib/axisExtrasHook.ts): fetch it once the
  // toolbar is up, so a first tool pick builds from the module cache. A failure is retried on that pick.
  // The captions ride that chunk (lib/uplotToolPlugins.ts): no extra chunk. Their callbacks run in call order,
  // so the latest pref wins; a failed load leaves the toolbar icon-only.
  useEffect(() => {
    loadToolPlugins().then(() => {
      if (wantLabels || labelsOn) setLabelsOn(Boolean(toolPlugins()?.syncToolbarLabels(barRef.current, wantLabels)));
    }, () => undefined);
  }, [wantLabels, labelsOn]);
  // Lasso mask draws on one graph only: a multi-panel layout drops it, and says why.
  useEffect(() => {
    if (stackOn && SINGLE_GRAPH_TOOLS.includes(tool)) {
      setPlotTool("zoom");
      setStatus(LASSO_STACK_NOTE);
    }
  }, [stackOn, tool, setPlotTool, setStatus]);

  const toggleGroupLabels = () => {
    toolbarPrefsSlot.save({ ...toolbarPrefs, showGroupLabels: !showGroupLabels });
  };

  // Homogeneous "select this as the active tool" buttons (Navigate/Inspect/
  // Analyze) all share the same wiring — active-tool comparison, shortcut
  // lookup, and setPlotTool onClick — so one mapper covers all three groups.
  const toolBtn = (t: ToolDef): BtnSpec => ({
    glyph: t.glyph,
    name: t.name,
    desc: t.desc,
    shortcut: keyForTool(t.id),
    active: tool === t.id,
    onClick: () => setPlotTool(t.id),
    ...(turned && !TURNED_TOOLS.includes(t.id) ? TURNED_OFF : {}),
    ...(stackOn && SINGLE_GRAPH_TOOLS.includes(t.id) ? { disabled: true, disabledReason: LASSO_STACK_NOTE } : {}),
  });

  // View/Export buttons each have bespoke active/disabled logic, so this only
  // merges the shared glyph/name/desc with per-instance overrides.
  const actionBtn = (a: ActionDef, extra: Partial<BtnSpec> & { onClick: () => void }): BtnSpec => ({
    glyph: a.glyph,
    name: a.name,
    desc: a.desc,
    ...extra,
  });

  const canResetView = Boolean(xLim || yLim);
  const canCopyImage = clipboardImageSupported();
  const lastShape = SHAPE_TOOLS.find((t) => t.kind === lastShapeKind);

  const annotate = (
    <span style={{ display: "inline-flex" }}>
      <button
        className={`qzk-tool-btn${drawShapeKind ? " active" : ""}`}
        aria-label={`Draw ${lastShape?.label ?? "Shape"}`}
        aria-pressed={Boolean(drawShapeKind)}
        data-tip="Draw Shape"
        data-tip-desc="Use the last drawing tool; choose another with the arrow"
        onClick={() => setDrawShapeKind(lastShapeKind)}
      >
        <ToolbarIcon glyph={lastShape?.glyph ?? "▱"} />
      </button>
      <button
        ref={shapeBtnRef}
        className="qzk-tool-btn qzk-caret"
        aria-label="Choose drawing tool"
        data-tip="Choose Drawing Tool"
        data-tip-desc="Pick a shape, text box or measurement tool"
        style={{ width: 14, paddingInline: 1 }}
        onClick={() => {
          const r = shapeBtnRef.current?.getBoundingClientRect();
          setShapeFlyout(r ? { x: r.left, y: r.bottom + 4 } : { x: 0, y: 0 });
        }}
      >
        <Icon d={CHEVRON_DOWN} />
      </button>
    </span>
  );
  const pickShape = (kind: (typeof SHAPE_TOOLS)[number]["kind"]) => {
    setLastShapeKind(kind);
    setDrawShapeKind(kind);
  };
  const shapeItem = (t: (typeof SHAPE_TOOLS)[number], label: string): ContextMenuItem => ({
    label,
    icon: <ToolbarIcon glyph={t.glyph} />,
    checked: drawShapeKind === t.kind,
    run: () => pickShape(t.kind),
  });
  const shapeItems: ContextMenuItem[] = SHAPE_TOOLS.map((t) => shapeItem(t, `Draw ${t.label}`));

  // Order matters: groups collapse into "⋯" from the END, so Navigate (the
  // most-used tools) never does. Export, the last group, is pinned on the bar.
  const groups: { label: string; buttons?: BtnSpec[]; custom?: ReactNode; after?: ReactNode; items?: ContextMenuItem[] }[] = [
    { label: "Navigate", buttons: NAVIGATE_TOOLS.map(toolBtn) },
    { label: "Inspect", buttons: INSPECT_TOOLS.map(toolBtn) },
    { label: "Analyze", buttons: ANALYZE_TOOLS.map(toolBtn) },
    { label: "Annotate", custom: annotate, items: shapeItems },
    {
      label: "View",
      buttons: [
        actionBtn(RESET_VIEW, {
          shortcut: RESET_VIEW_KEY,
          disabled: !canResetView,
          disabledReason: "Nothing to reset — the view is already at its default extents",
          onClick: onReset,
        }),
        actionBtn(SMART_SCALE, { onClick: onSmartScale }),
        actionBtn(STACK_MODE, {
          active: stackOn,
          desc: stackOn ? "Return to a single overlaid plot" : STACK_MODE.desc,
          onClick: toggleStackLayout,
        }),
        actionBtn(INSET_MODE, { active: insetMode, onClick: () => setInsetMode(!insetMode), ...(turned && !insetMode ? TURNED_OFF : {}) }),
        actionBtn(POLAR_MODE, { active: polarMode, onClick: () => setPolarMode(true) }),
        actionBtn(STAT_MODE, { active: statMode, onClick: () => setStatMode(true) }),
      ],
    },
    {
      label: "Export",
      after: <ExportAsButton />, // never overflows: Export is pinned on the bar
      buttons: [
        actionBtn(SAVE_PNG, { onClick: onSavePng }),
        actionBtn(COPY_DATA, { onClick: onCopyData }),
        actionBtn(COPY_FIGURE, {
          disabled: !canCopyImage,
          disabledReason: "Clipboard image copy isn't supported in this browser",
          onClick: onCopyFigure,
        }),
        actionBtn(SNAPSHOT_WINDOW, { onClick: onSnapshotWindow }),
      ],
    },
  ];

  const visible = useToolGroupFit(barRef, groups.length, `${showGroupLabels}${labelsOn}`, 1);
  const shown = (i: number) => i < visible || i === groups.length - 1;
  const collapsed = visible < groups.length - 1;
  const roving = useRovingToolbar(barRef); // one Tab stop, arrows within (UX8-I)
  usePublishDockClearance(barRef); // the plot host starts below the dock (figures audit #15)
  const overflowItems: ContextMenuItem[] = groups.filter((_, i) => !shown(i)).flatMap((g) => [
    { header: g.label },
    ...(g.items ??
      (g.buttons ?? []).map((b) => ({
        label: b.name,
        icon: <ToolbarIcon glyph={b.glyph} />,
        checked: b.active,
        disabled: b.disabled,
        title: b.disabled ? b.disabledReason : undefined,
        run: b.onClick,
      }))),
  ]);
  const optsItems: ContextMenuItem[] = [
    ...overflowItems,
    ...(overflowItems.length ? [{ separator: true as const }] : []),
    { label: "Group labels", checked: showGroupLabels, run: toggleGroupLabels },
  ];

  return (
    <div
      ref={barRef}
      className="qzk-glass qzk-float-tools"
      role="toolbar"
      aria-label="Plot tools"
      onFocus={roving.onFocus}
      onKeyDown={roving.onKeyDown}
    >
      {groups.map((g, i) => (
        <Fragment key={g.label}>
          <PlotToolbarGroup label={g.label} showLabel={showGroupLabels} collapsed={!shown(i)}>
            {g.custom ?? g.buttons?.map((b) => <ToolButton key={b.name} {...b} />)}
            {g.after}
          </PlotToolbarGroup>
          {shown(i) && i < groups.length - 1 && <span className="qzk-tool-sep" />}
        </Fragment>
      ))}
      {shapeFlyout && (
        <ContextMenu
          x={shapeFlyout.x}
          y={shapeFlyout.y}
          items={SHAPE_TOOLS.map((t) => shapeItem(t, t.label))}
          onClose={() => setShapeFlyout(null)}
        />
      )}
      <span className="qzk-tool-sep" data-tool-sep="opts" />
      <button
        ref={optsBtnRef}
        className="qzk-tool-btn"
        aria-label="Toolbar options"
        data-tool-opts=""
        data-tip={collapsed ? "More tools" : "Toolbar options"}
        data-tip-desc={
          collapsed ? "Tools that don't fit this window, plus group captions" : "Show or hide the group captions"
        }
        onClick={() => {
          const r = optsBtnRef.current?.getBoundingClientRect();
          setOptsFlyout(r ? { x: r.left, y: r.bottom + 4 } : { x: 0, y: 0 });
        }}
      >
        <Icon d={MORE} />
      </button>
      {optsFlyout && (
        <ContextMenu x={optsFlyout.x} y={optsFlyout.y} items={optsItems} onClose={() => setOptsFlyout(null)} />
      )}
    </div>
  );
}
