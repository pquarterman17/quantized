// The 2-D map's context menu (UX menus audit M4); opened by useMapContextMenu.

import { COLORMAPS, type ColormapName } from "../../lib/colormap";
import { copyImage } from "../../lib/clipboard";
import { useAnalysisExtras } from "../../store/analysisExtras";
import { openFigureDialog } from "../../store/figureDialogs";
import { useApp } from "../../store/useApp";
import { MATRIX_SOURCE_KEY } from "../../lib/matrixSource";
import { matrixStanding } from "../../lib/matrixStanding";
import ContextMenu, { type ContextMenuItem } from "../overlays/ContextMenu";
import { matrixMenuItems } from "./matrixMenu";

export interface MapMenuProps {
  x: number;
  y: number;
  datasetId: string | null;
  /** The map window the menu belongs to (absent on the Map tab): the popup reads its page's colours. */
  windowId?: string;
  canvas: HTMLCanvasElement | null;
  cmap: string;
  /** The map has an imported Origin page: picking viridis must not fall back to the page's own colours. */
  hasPage?: boolean;
  logZ: boolean;
  contourOn: boolean;
  /** Explicit colour limits are set (Reset range has something to reset). */
  hasColorLimits: boolean;
  /** The displayed axes are an RSM pair (cuts are meaningful), or null. */
  cutSpace: string | null;
  /** The vector export (the toolbar's ⤓). */
  onExport: () => void;
  /** Add the map to a report as a labelled snapshot. */
  onReport?: () => void;
  onClose: () => void;
}

/** Copy the canvas the map is painted on, as a PNG image. */
async function copyCanvas(canvas: HTMLCanvasElement | null, say: (message: string, tone?: "danger") => void): Promise<void> {
  const blob = await new Promise<Blob | null>((resolve) => (canvas ? canvas.toBlob(resolve, "image/png") : resolve(null)));
  say(blob && (await copyImage(blob)) ? "copied the map figure" : "can't copy the map figure: clipboard images are unavailable here", blob ? undefined : "danger");
}

export default function MapContextMenu({ x, y, datasetId, windowId, canvas, cmap, hasPage, logZ, contourOn, hasColorLimits, cutSpace, onExport, onReport, onClose }: MapMenuProps) {
  const setMapColormap = useApp((s) => s.setMapColormap);
  const setMapLogZ = useApp((s) => s.setMapLogZ);
  const setContourOn = useApp((s) => s.setContourOn);
  const setMapColorLimits = useApp((s) => s.setMapColorLimits);
  const setRoiCutsOpen = useApp((s) => s.setRoiCutsOpen);
  const setStatus = useApp((s) => s.setStatus);
  const datasets = useApp((s) => s.datasets);
  const ds = datasets.find((d) => d.id === datasetId);
  const isMatrix = ds?.data.metadata["map_grid"] === "native" && Array.isArray(ds.data.metadata["map_shape"]);
  const sourceId = (ds?.data.metadata[MATRIX_SOURCE_KEY] as { source?: unknown } | undefined)?.source;
  const standing = ds && isMatrix ? matrixStanding(ds, typeof sourceId === "string" ? datasets.find((d) => d.id === sourceId) : undefined) : null;
  const items: ContextMenuItem[] = [
    { label: "Map operations…", run: () => useAnalysisExtras.getState().show("map-ops") },
    { label: "Fit a map stack…", run: () => useAnalysisExtras.getState().show("map-stack-fit") },
    {
      label: "ROI cuts…",
      run: () => setRoiCutsOpen(true),
      disabled: cutSpace == null,
      title: cutSpace == null ? "Needs a 2-D map plotted against 2θ/ω or Qx/Qz." : undefined,
    },
    { separator: true },
    { label: "Color map", submenu: Object.keys(COLORMAPS).map((n) => ({ label: n, checked: n === cmap, run: () => setMapColormap(datasetId, n as ColormapName, hasPage) })) },
    { label: "Colour map…", run: () => datasetId && openFigureDialog({ kind: "colorMap", datasetId, windowId }), disabled: !datasetId },
    { label: "Log color scale", checked: logZ, run: () => setMapLogZ(datasetId, !logZ) },
    { label: "Contour lines", checked: contourOn, run: () => setContourOn(!contourOn) },
    {
      label: "Reset color range",
      run: () => setMapColorLimits(datasetId, null),
      disabled: !hasColorLimits,
      title: hasColorLimits ? undefined : "The color range is already automatic.",
    },
    ...(ds && isMatrix ? [{ label: "Matrix", submenu: matrixMenuItems(ds.id, standing?.standing ?? null) }] : []),
    { separator: true },
    { label: "Copy figure", run: () => void copyCanvas(canvas, setStatus) },
    { label: "Export figure…", run: onExport },
    { label: "Add to report…", run: () => onReport?.(), disabled: !onReport, title: "Adds the map to a report as a labelled snapshot (Snapshot of <map> at <time>)." },
  ];
  return <ContextMenu x={x} y={y} items={items} help={{ label: "2-D maps", query: "map operations" }} onClose={onClose} />;
}
