// The MDI chrome around one plot window's content (MULTI_PLOT_PLAN item 3):
// a draggable title bar (window title + dataset badge), a resize grip, a
// close button, and a focus highlight using `--accent`. Geometry/z mutations
// flow through the existing store actions (moveWindow/resizeWindow/
// raiseWindow/focusWindow — Key Decision 3). Live gestures preview directly
// on this frame once per animation frame and commit to the store only on
// release, keeping sibling plots out of React's hot path.
//
// Item 8 adds double-click-the-title-BAR to toggle maximize/restore (the
// Origin habit); item 10 adds double-click-the-title-TEXT to rename inline
// (DatasetRow/FolderRow's pattern) and a channel-count/rows badge next to
// the existing dataset-name badge. The two double-clicks don't collide: the
// title text's own handler stops propagation, so a double-click that starts
// on the editable text never also reaches the title bar's maximize toggle.
//
// A separate component from `overlays/ToolWindow` (the 24-consumer workshop
// floating panel — GUI_INTERACTION_PLAN #10 gave it its OWN store-backed
// geometry in store/toolwindows.ts, distinct from this MDI plot-window
// slice): the two live in unrelated stores because a workshop's identity is
// its `id` prop (stable across close/reopen) while a plot window's identity
// is a generated `PlotWindow.id` (MULTI_PLOT_PLAN's window-management
// model) — different lifecycles, different clamp/snap rules (this one snaps
// to siblings + the canvas; ToolWindow clamps its title bar to the
// viewport). It shares the `qzk-win*` naming FAMILY (see shell.css) under a
// distinct `qzk-plotwin*` prefix so the two don't collide in the stylesheet.

import { type ReactNode, useEffect, useState } from "react";

import type { AxisZone } from "../../lib/dragaxis";
import { type PlotWindow } from "../../lib/plotview";
import { resolvePlotBg } from "../../lib/uplotOpts";
import { useApp } from "../../store/useApp";
import { useDragEndReset } from "../Stage/useDragEndReset";
import { useWindowsStore } from "../../store/hooks/useWindowsStore";
import { isFileDrag } from "../../lib/fileDrop";
import { dropOntoGraph, isLibraryDrag } from "../Stage/graphDrop";
import { COLUMN_DND, DATASET_DND } from "../Library/dnd";
import { Badge } from "../primitives";
import { AxisZoneBands, bandAt, viewTurned } from "../Stage/AxisZoneBands";
import FirstPlotSummary from "./FirstPlotSummary";
import { deferFocusOnLegendPress } from "./legendPressFocus";
import WindowTitleButtons from "./WindowTitleButtons";
import { clampPlotWindowPosition, type ResizeEdge, usePlotWindowGesture } from "./usePlotWindowGesture";

const RESIZE_EDGES: ResizeEdge[] = ["n", "e", "s", "w", "ne", "nw", "se", "sw"];

export interface PlotWindowFrameProps {
  win: PlotWindow;
  focused: boolean;
  /** Dataset display name for the title-bar badge (undefined = unbound /
   *  removed dataset — see MULTI_PLOT_PLAN decision #4). */
  datasetName: string | undefined;
  /** Channel-count/row-count for the item-10 mono badge (undefined = unbound
   *  window, matching `datasetName`). */
  datasetMeta?: { channels: number; rows: number };
  /** The hosting canvas's current size (from `WindowCanvas`'s own
   *  ResizeObserver) — used to keep the title bar reachable (never fully
   *  off-canvas), both live while dragging and reactively when the canvas
   *  itself resizes. Undefined (e.g. in isolation/tests) skips clamping. */
  bounds?: { width: number; height: number };
  /** The window layout's own title-bar controls, in place of the classic buttons. */
  controls?: ReactNode;
  children: ReactNode;
}

export default function PlotWindowFrame({
  win,
  focused,
  datasetName,
  datasetMeta,
  bounds,
  controls,
  children,
}: PlotWindowFrameProps) {
  const moveWindow = useWindowsStore((s) => s.moveWindow);
  const focusWindow = useWindowsStore((s) => s.focusWindow);
  const raiseWindow = useWindowsStore((s) => s.raiseWindow);
  const toggleMaximizeWindow = useWindowsStore((s) => s.toggleMaximizeWindow);
  const renameWindow = useWindowsStore((s) => s.renameWindow);
  const rebindWindow = useWindowsStore((s) => s.rebindWindow);
  const activeDrag = useApp((s) => s.activeDrag);
  const { frameRef, beginDrag } = usePlotWindowGesture(win, bounds);

  // Item 14: this frame is a drop target for a Library dataset drag
  // (DATASET_DND — the SAME dataTransfer type DatasetRow sets, so a row
  // dragged over a window and a row dragged over a folder are one gesture).
  // True while such a drag hovers the frame — drives the accent highlight.
  // "add" (gap audit 3 N1): over a graph's PLOT BODY, a dropped dataset or
  // book joins the graph as linked curves instead of replacing it.
  const [dropping, setDropping] = useState<false | "rebind" | "add">(false);
  // Worksheet columns over an UNFOCUSED window's plot body pick an axis by its edge bands, as on the focused stage (Stage/AxisDropZones).
  const [bands, setBands] = useState<{ zone: AxisZone | null } | null>(null);
  useDragEndReset(dropping !== false, () => (setDropping(false), setBands(null))); // Esc / a drop elsewhere: no dragleave of ours
  const turned = viewTurned(win.view);
  const bandOf = (e: React.DragEvent): AxisZone | null => {
    const body = (e.target as Element).closest?.(".qzk-plotwin-body");
    return body && !focused && e.dataTransfer.types.includes(COLUMN_DND) ? bandAt(e, body, turned) : null;
  };

  // Item 10: double-click the title TEXT (not the bar) to rename inline —
  // null = not editing (DatasetRow/FolderRow's own inline-rename pattern).
  const [renaming, setRenaming] = useState<string | null>(null);
  const displayTitle = win.title || datasetName || "Untitled graph";
  // Item 18: this window's own background override, resolved to a concrete
  // colour for the body's inline style — the SAME chokepoint `buildOpts`
  // uses for canvas draw colours (`lib/uplotOpts.ts`'s `resolvePlotBg`).
  const { axesBg } = resolvePlotBg(win.bg);
  const commitRename = () => {
    if (renaming != null && renaming.trim()) renameWindow(win.id, renaming.trim());
    setRenaming(null);
  };

  // Canvas-resize reflow: re-clamp this window's position so its title bar stays reachable (a browser-window shrink
  // can otherwise strand it off-canvas). Also on a position change: an undo or a loaded workspace can restore one
  // that no longer fits. A live drag never reaches the store (`data-gesturing`), and a commit is already clamped.
  const { x, y } = win.geometry;
  const width = bounds?.width, height = bounds?.height;
  useEffect(() => {
    if (width === undefined || height === undefined || win.winState === "maximized" || frameRef.current?.hasAttribute("data-gesturing")) return;
    const clamped = clampPlotWindowPosition(x, y, { width, height });
    if (clamped.x !== x || clamped.y !== y) moveWindow(win.id, clamped.x, clamped.y);
  }, [width, height, x, y, win.id, win.winState, frameRef, moveWindow]);

  // Capture-phase focus raises the frame before child/uPlot handlers run —
  // except on a background magnifier inset, which edits this window in place
  // and focuses it once done (the swap would unmount it mid-gesture).
  const onFrameCapture = (e: React.PointerEvent) => {
    if ((e.target as Element).closest?.("[data-inset-box]")) return;
    // The focused plot may sit under a map or worksheet raised after it: a click brings it back to the
    // front, which is what the figure commands read as "the window the user is working in".
    if (!focused) { if (!deferFocusOnLegendPress(e, () => focusWindow(win.id))) focusWindow(win.id); } // a legend row press may start a drag: focus on release
    else raiseWindow(win.id);
  };

  // Which drop a Library drag over this frame makes: on a graph's plot body,
  // a dataset or a whole book ADDS curves; elsewhere a dataset rebinds.
  const dropMode = (e: React.DragEvent): "rebind" | "add" | null => {
    if (win.kind === "snapshot" || win.kind === "panel") return null;
    const types = e.dataTransfer.types;
    const onBody = win.kind === "plot" && !!win.datasetId && !!(e.target as Element).closest?.(".qzk-plotwin-body");
    if (onBody && (isLibraryDrag(types) || types.includes(COLUMN_DND) || isFileDrag(e.dataTransfer))) return "add";
    return types.includes(DATASET_DND) ? "rebind" : null;
  };
  const addDroppedCurves = (e: React.DragEvent) => {
    if (!win.datasetId) return;
    const zone = bandOf(e);
    if (!focused) focusWindow(win.id); // the graph to add to is this window's
    dropOntoGraph(win.datasetId, e.dataTransfer, zone, { id: win.id, e: e.nativeEvent }); // files, worksheet columns (onto a band: its axis), Library data
  };

  const maximized = win.winState === "maximized";
  // A maximized frame keeps its z (figures audit #15): without it, any normal
  // sibling (which always carries one) painted over it, so Maximize did not
  // stick and a double-clicked title bar seemed to make its window vanish.
  const style: React.CSSProperties = maximized
    ? { position: "absolute", inset: 0, padding: 0, zIndex: win.z }
    : {
        position: "absolute",
        left: win.geometry.x,
        top: win.geometry.y,
        width: win.geometry.w,
        height: win.geometry.h,
        zIndex: win.z,
      };

  // A right-click on a BACKGROUND window only focuses it (via the pointerdown
  // capture above) — the focused window's own PlotStage owns the plot context
  // menu. Suppress the native browser menu here so a background right-click
  // never flashes one before/around the focus swap. A focused window is left
  // alone: PlotStage (or the title bar) manages its own contextmenu. Item-17
  // document windows (never focused) also take this path — harmless, since
  // preventDefault doesn't stop propagation: WorksheetPane's own column/row
  // context menus (which preventDefault themselves) still open normally.
  const onFrameContextMenu = (e: React.MouseEvent) => {
    if (!focused) e.preventDefault();
  };

  // GUI_INTERACTION #3 sub-item 2b: the SAME eligibility a real drop already
  // checks (kind !== snapshot/panel) — every OTHER eligible frame lights up
  // the moment a dataset drag starts, not only the one the pointer happens
  // to be over (`dropping`, above).
  const isDropCandidate =
    ((activeDrag?.kind === "dataset" || activeDrag?.datasetId != null) && win.kind !== "snapshot" && win.kind !== "panel" && !dropping) ||
    (activeDrag?.kind === "column" && win.kind === "plot" && !!win.datasetId && !dropping); // worksheet columns add curves to a graph

  return (
    <div
      ref={frameRef}
      data-qz-window={win.id}
      data-work-surface=""
      tabIndex={-1}
      className={`qzk-plotwin${focused ? " focused" : ""}${dropping ? " dropping" : ""}${dropping === "add" && !bands?.zone ? " dropping-add" : ""}${isDropCandidate ? " drop-candidate" : ""}`}
      style={style}
      onPointerDownCapture={onFrameCapture}
      onContextMenuCapture={onFrameContextMenu}
      onDragOver={(e) => {
        // Neither a snapshot ("frozen means frozen") nor a panel window
        // (item 19 — its binding is `panel.datasetIds`, not this single-id
        // field) advertises a rebind it would silently ignore: no highlight,
        // no preventDefault, so the drop falls through to the canvas beneath
        // (which opens a NEW window for it instead).
        const mode = dropMode(e);
        if (!mode) return;
        e.preventDefault(); // required every dragover to keep the drop legal
        if (dropping !== mode) setDropping(mode);
        if (mode === "add" && e.dataTransfer.types.includes(COLUMN_DND) && !focused) {
          const zone = bandOf(e);
          if (!bands || bands.zone !== zone) setBands({ zone });
        }
      }}
      onDragLeave={() => (setDropping(false), setBands(null))}
      onDrop={(e) => {
        const mode = dropMode(e);
        if (!mode) return;
        e.preventDefault();
        if (!isFileDrag(e.dataTransfer)) e.stopPropagation(); // a frame drop must never ALSO create a canvas window (a file drop is marked taken instead, so the window-wide handler still hides its overlay)
        setDropping(false);
        setBands(null);
        if (mode === "add") return addDroppedCurves(e);
        const droppedId = e.dataTransfer.getData(DATASET_DND);
        // The explicit gesture — rebinds even a pinned window (item 14).
        if (droppedId) rebindWindow(win.id, droppedId);
      }}
    >
      <div
        className="qzk-plotwin-titlebar"
        title="Drag to move · double-click to maximize · drop a dataset here to rebind (on the graph: add its curves)"
        onPointerDown={beginDrag("move")}
        onDoubleClick={() => toggleMaximizeWindow(win.id)}
      >
        {renaming != null ? (
          <input aria-label="Window title"
            className="qz-input qzk-plotwin-rename"
            autoFocus
            value={renaming}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => setRenaming(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitRename();
              if (e.key === "Escape") setRenaming(null);
            }}
          />
        ) : (
          <span
            className="qzk-plotwin-title"
            title={controls ? displayTitle : `${displayTitle} — double-click to rename`}
            onDoubleClick={controls ? undefined : (e) => { // the layout: the whole bar maximizes, Rename is in its menu
              e.stopPropagation(); // renames, never also toggles maximize
              setRenaming(displayTitle);
            }}
          >
            {displayTitle}
          </span>
        )}
        {win.kind === "snapshot" && (
          // Item 11: the "frozen" indicator — a snapshot window's data was
          // captured at freeze time and does not follow the source dataset.
          <span
            className="qzk-plotwin-frozen"
            title="Frozen snapshot — captured at freeze time; does not follow the source dataset"
          >
            <Badge tone="accent">⎘ frozen</Badge>
          </span>
        )}
        {win.kind === "worksheet" && (
          // Item 17: the document-kind indicator (glyphs, never emoji) — the
          // snapshot "⎘ frozen" badge's sibling for the live document kinds.
          <span
            className="qzk-plotwin-kind"
            title="Worksheet window — the bound dataset's live, editable sheet"
          >
            <Badge tone="accent">▦ sheet</Badge>
          </span>
        )}
        {win.kind === "map" && (
          <span className="qzk-plotwin-kind" title="Map window — 2-D map of the bound dataset">
            <Badge tone="accent">▩ map</Badge>
          </span>
        )}
        {win.kind === "panel" && (
          // Item 19 v1: the composite-window indicator, mirroring the
          // worksheet/map kind badges above — the layout name so a glance
          // says row/column/grid/overlay.
          <span
            className="qzk-plotwin-kind"
            title={`${win.panel?.layout ?? "grid"} panel — ${(win.panel?.datasetIds ?? []).length} dataset(s)`}
          >
            <Badge tone="accent">{win.panel?.layout ?? "grid"} layout</Badge>
          </span>
        )}
        {datasetName && datasetName !== displayTitle && <span className="qzk-plotwin-badge">{datasetName}</span>}
        {datasetMeta && (
          <Badge tone="accent" className="qzk-plotwin-meta">
            {datasetMeta.rows} pts · {datasetMeta.channels} ch
          </Badge>
        )}
        {focused && win.kind === "plot" && datasetMeta && <FirstPlotSummary />}
        {controls ?? <WindowTitleButtons win={win} />}
      </div>
      <div
        className="qzk-plotwin-body"
        data-graph-drop={win.kind === "plot" && win.datasetId ? "" : undefined} // files dropped here join the graph: no "Drop to import" overlay
        style={win.bg !== "theme" ? { background: axesBg } : undefined}
      >
        {children}
        {bands && <AxisZoneBands zone={bands.zone} turned={turned} />}
      </div>
      {!maximized && (
        RESIZE_EDGES.map((edge) => (
          <div
            key={edge}
            className={`qzk-plotwin-resize qzk-plotwin-resize-${edge}`}
            data-resize-edge={edge}
            aria-hidden="true"
            onPointerDown={beginDrag(edge)}
          />
        ))
      )}
    </div>
  );
}
