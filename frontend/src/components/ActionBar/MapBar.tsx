// The map set: the map toolbar's own controls in fixed places. The cuts sit in one menu; on a map that has no
// diffraction axes they are disabled with the reason instead of leaving the bar.
//
// Collapse order: colour limits, the X / Y / Z columns, map operations, the axes pair, contours and log, the palette,
// then the cuts. The region tools, 3-D, Undo, Redo, Copy, Export and Layout stay.

import { useContext } from "react";

import * as G from "../../lib/glyphs";
import { BarWindow } from "../../lib/barPlacement";
import type { ColormapName } from "../../lib/colormap";
import { mapViewFor } from "../../lib/mapView";
import { useAnalysisExtras } from "../../store/analysisExtras";
import { useApp } from "../../store/useApp";
import type { ContextMenuItem } from "../overlays/contextMenuTypes";
import type { MapToolbarProps } from "../Stage/MapToolbar";
import MapToolbarColorLimits from "../Stage/MapToolbarColorLimits";
import { useMap3dPanelOpen } from "../Stage/useMap3dPanelOpen";
import ActionBarRow from "./ActionBarRow";
import type { FitStep } from "./barFit";
import type { BarButtonSpec, BarGroup } from "./barTypes";
import { historyGroup, useLayoutGroup } from "./layoutMenu";
import { askColorLimits, askCutWidth } from "../../store/mapPrompts";
import { commandState, useBarCommands } from "./useBarCommands";
import { useBarTitle } from "./useBarTitle";

const STEPS: readonly FitStep[] = [
  { id: "limits", to: "more" }, { id: "columns", to: "more" }, { id: "ops", to: "more" }, { id: "axes", to: "more" }, { id: "marks", to: "more" }, { id: "palette", to: "more" }, { id: "cuts", to: "more" },
];
const NO_CUTS = "Cuts need a map on angle or Q axes (an XRD area scan)";
const NOT_GRID = "Needs a map measured on a regular grid";

interface Choice { v: string | number; text: string }

function Picker({ label, name, value, options, onChange }: { label: string; name: string; value: string | number; options: Choice[]; onChange: (v: string) => void }) {
  return (
    <label className="qzk-bar-pick">
      {label}
      <select className="qz-select" aria-label={name} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o.v} value={o.v}>{o.text}</option>)}
      </select>
    </label>
  );
}

const pickItem = (name: string, value: string | number, options: Choice[], onChange: (v: string) => void): ContextMenuItem => ({
  label: name, submenu: options.map((o) => ({ label: o.text, checked: o.v === value, run: () => onChange(String(o.v)) })),
});

export default function MapBar(p: MapToolbarProps) {
  const ref = useContext(BarWindow);
  const cmd = useBarCommands();
  useApp(commandState);
  const layout = useLayoutGroup(cmd, false);
  const name = useBarTitle(ref);
  const [panel3d, setPanel3d] = useMap3dPanelOpen();
  const on3d = useApp((s) => Boolean(mapViewFor(s.mapViews, p.datasetId).view3d));

  const button = (id: string, label: string, run: () => void, extra: Partial<BarButtonSpec> = {}): BarButtonSpec => ({ type: "button", id, name: label, run, ...extra });
  const cut = (mode: "h" | "v" | "seg", label: string, desc: string, off: string | null = null): BarButtonSpec =>
    button(`cut-${mode}`, label, () => p.onSetCutMode(p.cutMode === mode ? "off" : mode), { pressed: p.cutMode === mode, off, desc });
  const noGrid = p.gridable ? null : NOT_GRID;
  const cuts: BarButtonSpec[] = [
    cut("h", "H-cut", "Click the map: intensity along the horizontal axis at that height", noGrid),
    cut("v", "V-cut", "Click the map: intensity along the vertical axis at that position", noGrid),
    cut("seg", "Segment cut", "Drag any line across the map for a profile along it"),
    button("ruler", "Angled cut", p.onToggleRuler, { pressed: p.rulerMode === "ruler", desc: "Drag along the cut; its handles set length, angle and width" }),
    button("wedge", "Sector wedge", p.onToggleWedge, { pressed: p.wedgeMode === "sector", off: p.cutSpace === "q" ? null : "Needs the Q-space view: switch to Q first" }),
    button("sum-x", "Project onto the horizontal axis", () => p.onProjection("pixels"), { off: noGrid }),
    button("sum-y", "Project onto the vertical axis", () => p.onProjection("frames"), { off: noGrid }),
  ];
  const row = (b: BarButtonSpec): ContextMenuItem => ({ label: b.name, run: b.run, checked: b.pressed, disabled: Boolean(b.off), title: b.off ?? b.desc });
  const armedCut = cuts.find((b) => b.pressed);

  const labels = p.labels.map((text, v) => ({ v, text }));
  const maps = p.cmapOptions.map((n) => ({ v: n, text: n }));
  const setMap = (v: string) => p.onCmapChange(v as ColormapName);
  const noBox = p.boxDrawable ? null : "This map has no axes to draw a region on";
  const noQ = p.qAvailable ? null : "This map has no Q columns";

  const groups: BarGroup[] = [
    historyGroup(cmd),
    {
      id: "regions", label: "Region tools", controls: [
        button("box", "Integration box", p.onToggleRoi, { glyph: "▣", pressed: p.roiMode === "roi", off: noBox, desc: "Drag on the map to draw one; its own bar shows the profile and statistics" }),
        button("polygon", "Polygon ROI", () => p.onTogglePolygon?.(), { glyph: G.mapPolygonRoi, pressed: p.polygonMode === "polygon", off: noBox, desc: "Click to add corners; double-click or Enter closes it" }),
        button("pick", "Pick point", p.onTogglePick, { glyph: G.mapPickPoint, pressed: p.pickMode === "pick", desc: "Click the map to fill the location for pixel extraction" }),
      ],
    },
    {
      id: "cuts", label: "Cuts", controls: [
        { type: "menu", id: "cuts", name: armedCut ? `Cuts: ${armedCut.name}` : "Cuts", text: "Cuts", desc: "Line cuts, a sector wedge and projections", pressed: armedCut !== undefined, off: p.cutSpace === null ? NO_CUTS : null, items: () => cuts.map(row) },
        {
          type: "node", id: "cut-width",
          items: () => [{ label: "Cut width…", disabled: p.cutMode === "off", title: p.cutMode === "off" ? "Choose a cut first" : p.cutWidthTooltip, run: () => void askCutWidth(p.cutWidth, p.onSetCutWidth) }],
          node: <label className="qzk-bar-pick" title={p.cutWidthTooltip}>w<input type="number" className="qz-input width" aria-label="Cut width" min={0} step="any" disabled={p.cutMode === "off"} value={p.cutWidth} onChange={(e) => p.onSetCutWidth(Math.max(0, Number(e.target.value) || 0))} /></label>,
        },
      ],
    },
    {
      id: "axes", label: "Map axes", controls: [
        button("angular", "Angular axes (2θ/ω)", p.onAngular, { text: "2θ/ω", pressed: p.qAvailable && p.isAngular, off: noQ }),
        button("q", "Q-space axes", p.onQ, { text: "Q", pressed: p.qAvailable && p.isQ, off: noQ, desc: "Reciprocal space: Qx and Qz" }),
      ],
    },
    {
      id: "columns", label: "Map columns", controls: (["X", "Y", "Z"] as const).map((axis, slot) => {
        const set = (v: string) => p.onKeyChange(slot as 0 | 1 | 2, Number(v));
        return { type: "node", id: axis, node: <Picker label={axis} name={`${axis} channel`} value={p.keys[slot]} options={labels} onChange={set} />, items: () => [pickItem(`${axis} channel`, p.keys[slot], labels, set)] };
      }),
    },
    {
      id: "palette", label: "Colors", controls: [
        { type: "node", id: "cmap", node: <Picker label="map" name="Colormap" value={p.cmap} options={maps} onChange={setMap} />, items: () => [pickItem("Colormap", p.cmap, maps, setMap)] },
        ...(p.onColours ? [button("colors", "Colors and color bar…", p.onColours, { glyph: "◐", desc: "Palette, colors beyond the range, color bar side, size and ticks" })] : []),
      ],
    },
    {
      id: "marks", label: "Intensity", controls: [
        button("log", "Log intensity scale", p.onToggleLogZ, { text: "Log", pressed: p.logZ, desc: "For data with a high dynamic range, such as RSM" }),
        button("contours", "Contours", p.onToggleContour, { glyph: G.presetSpline, pressed: p.contourOn, desc: "Contour lines; their levels are in the Format window's 2-D map card" }),
      ],
    },
    {
      id: "limits", label: "Color limits",
      controls: [{ type: "node", id: "clim", node: <MapToolbarColorLimits datasetId={p.datasetId} painted={p.painted} />, items: () => [{ label: "Color limits…", run: () => void askColorLimits(p.datasetId) }] }],
    },
    { id: "view3d", label: "3-D view", controls: [button("view3d", "3-D view", () => setPanel3d((v) => !v), { text: "3-D", pressed: on3d || panel3d, desc: "Surface, 3-D scatter or 3-D waterfall: drag to rotate, wheel to zoom" })] },
    { id: "ops", label: "Map operations", controls: [button("map-ops", "Map operations…", () => useAnalysisExtras.getState().show("map-ops"), { glyph: G.arrangePanels, desc: "Crop, flip, rotate, level, map math" })] },
  ];
  const right: BarGroup[] = [
    { id: "copy", label: "Copy", controls: [button("copy", "Copy figure", () => undefined, { text: "Copy", glyph: G.actionCopyFigure, off: "Copy figure is not available for a map: use Export, or right-click the map" })] },
    {
      id: "export", label: "Export", controls: [{
        type: "split", id: "export", main: button("export", "Export map…", p.onExport, { text: "Export", glyph: G.actionSavePng, desc: "PDF, SVG or PNG" }),
        menu: { type: "menu", id: "export-as", name: "Export as", desc: "The export dialog, or a report", items: () => [{ label: "Export map…", run: p.onExport }, ...(p.onReport ? [{ label: "Add map to report", run: p.onReport }] : [])] },
      }],
    },
    layout,
  ];
  return <ActionBarRow title={name} groups={groups} right={right} steps={STEPS} />;
}
