// The lazy host for the figures-audit dialogs (#6 Axis, #8 Plot type, and gap
// audit 2 #8's per-curve Plot Details, gap audit 3's Layer Contents and #15's
// Layer properties),
// mounted by AppOverlays only while `store/figureDialogs.ts` has one open.
// A modal on the app's escape stack, focus-trapped like every other modal.

import { useId, useRef, useState } from "react";

import { useEscapeSurface } from "../../../lib/escapeStack";
import { sanitizeLayers } from "../../../lib/graphLayers";
import { useFigureDialog, type FigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import { useDialogFocus } from "../useDialogFocus";
import AxisDialog from "./AxisDialog";
import { DiscardBar, useDiscardGuard } from "./DiscardGuard";
import { AppliedContext } from "../../../lib/useApplySession";
import StackCurvesDialog from "./StackCurvesDialog";
import ColorGradientDialog from "./ColorGradientDialog";
import GraphLayerDialog from "./GraphLayerDialog";
import LegendDialog from "./LegendDialog";
import MapColourDialog from "./MapColourDialog";
import LayerContentsDialog from "./LayerContentsDialog";
import NoteDialog from "./NoteDialog";
import ShapeDialog from "./ShapeDialog";
import RefLineDialog from "./RefLineDialog";
import RegionShadeDialog from "./RegionShadeDialog";
import { FooterSlot } from "./ApplyButtons";
import { SubjectSlot } from "./DialogSubject";
import { useDialogFit } from "./useDialogFit";
import PanelsDialog from "./PanelsDialog";
import PieDialog from "./PieDialog";
import PointFormatDialog from "./PointFormatDialog";
import PolarDialog from "./PolarDialog";
import RadarCurveDialog from "./RadarCurveDialog";
import SmithDialog from "./SmithDialog";
import RadarDialog from "./RadarDialog";
import PlotDetailsDialog from "./PlotDetailsDialog";
import PanelCurveStyleDialog from "./PanelCurveStyleDialog";
import PanelLegendDialog from "./PanelLegendDialog";
import PlotSetupDialog from "./PlotSetupDialog";
import PlotTypeGallery from "./PlotTypeGallery";
import StatBarDialog from "./StatBarDialog";
import StatBoxDialog from "./StatBoxDialog";
import StatSigDialog from "./StatSigDialog";
import StatSigHandDialog from "./StatSigHandDialog";
import { StatPairedDialog, StatStripDialog, StatViolinDialog } from "./StatModeDialogs";
import { DialogSurface } from "../DialogSurface";

const LAYER_TITLES = { inset: "Inset graph", image: "Image", table: "Table" } as const;

/** The popup's name by its kind, one per line (a graph layer is named for what it shows). */
const TITLES: Record<Exclude<NonNullable<FigureDialog>["kind"], "graphLayer">, string> = {
  axis: "Axis",
  plotDetails: "Format curves",
  layerContents: "Graph data",
  plotSetup: "Plot setup",
  plotType: "Change plot type",
  colorGradient: "Color gradient and curve lists",
  stackCurves: "Offset curves",
  legend: "Legend",
  panels: "Panels",
  note: "Note",
  shape: "Shape",
  refLine: "Reference line",
  regionShade: "Shaded region",
  statBar: "Bar look",
  statBox: "Box look",
  statViolin: "Violin look",
  statStrip: "Strip look",
  statPaired: "Paired plot look",
  statSig: "Significance marks",
  statSigHand: "Significance bracket",
  colorMap: "Colour map",
  pointFormat: "Format point",
  pie: "Pie chart",
  polar: "Polar plot",
  radar: "Radar chart",
  radarCurve: "Radar curve",
  smith: "Smith chart",
  smithCurve: "Smith chart trace",
};

export default function FigureDialogs() {
  const open = useFigureDialog((s) => s.open);
  const close = () => useFigureDialog.setState({ open: null });
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const [footer, setFooter] = useState<HTMLElement | null>(null);
  const [subject, setSubject] = useState<HTMLElement | null>(null);
  const layers = useApp((s) => s.layers);
  const guard = useDiscardGuard(open, close);
  useEscapeSurface("modal", () => { close(); return true; }, open !== null);
  useDialogFocus(dialogRef, open !== null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  useDialogFit(dialogRef, bodyRef, open !== null);
  if (!open) return null;
  // UX10-D: a layer dialog is named for what the Insert command made ("Table",
  // like Insert ▸ Table…), not the generic "Layer properties".
  const layerKind = open.kind === "graphLayer" ? (open.draft ?? sanitizeLayers(layers).find((l) => l.id === open.id))?.kind : undefined;
  const title = open.kind === "graphLayer" ? (layerKind ? LAYER_TITLES[layerKind] : "Graph layer") : TITLES[open.kind];
  return (
    <DialogSurface>
    <div className="qz-overlay-backdrop" onMouseDown={guard.onBackdrop}>
      <div
        className="qzk-glass qz-dialog"
        role="dialog"
        aria-labelledby={titleId}
        ref={dialogRef}
        tabIndex={-1}
        style={{ maxWidth: `max(${open.kind === "plotSetup" ? 640 : 480}px, min(var(--qz-tabs-w, 0px), 96vw))`, maxHeight: "calc(100vh - 32px)", display: "flex", flexDirection: "column", overflow: "hidden" }}
        onMouseDown={(e) => e.stopPropagation()}
        {...guard.editProps}
      >
        {/* The title stays on top, the fields scroll, and the OK / Cancel / Apply footer stays below them (the buttons are portaled into it),
            so a tall popup in a small window never hides its buttons; the "Discard your changes?" bar sits under the footer. */}
        <h2 style={{ flex: "0 0 auto" }}><span id={titleId} style={{ flex: "0 0 auto" }}>{title}</span><span ref={setSubject} className="qz-dialog-subject" /></h2>
        <SubjectSlot.Provider value={subject}>
        <FooterSlot.Provider value={footer}>
        <div ref={bodyRef} className="qz-dialog-body" style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto" }} data-testid="figure-dialog-body">
        <AppliedContext.Provider value={guard.markApplied}>
        {open.kind === "axis" ? <AxisDialog key={`${open.axis}${open.scope?.panel ?? ""}${open.tab ?? ""}`} axis={open.axis} scope={open.scope} tab={open.tab} onClose={close} />
          : open.kind === "plotDetails" ? (open.scope ? <PanelCurveStyleDialog key={`${open.scope.panel}#${open.channel}`} channel={open.channel} panel={open.scope.panel} onClose={close} /> : <PlotDetailsDialog key={open.channel} channel={open.channel} onClose={close} />)
          : open.kind === "plotSetup" ? <PlotSetupDialog seed={open.seed} onClose={close} />
          : open.kind === "layerContents" ? <LayerContentsDialog onClose={close} />
          : open.kind === "legend" ? (open.scope ? <PanelLegendDialog key={open.scope.panel} panel={open.scope.panel} onClose={close} /> : <LegendDialog key={open.id ?? "first"} id={open.id} onClose={close} />)
          : open.kind === "refLine" ? <RefLineDialog key={open.id} id={open.id} onClose={close} />
          : open.kind === "regionShade" ? <RegionShadeDialog key={open.id} id={open.id} onClose={close} />
          : open.kind === "shape" ? <ShapeDialog key={open.id} id={open.id} conv={open.conv} onClose={close} />
          : open.kind === "note" ? <NoteDialog key={open.id} id={open.id} conv={open.conv} onClose={close} />
          : open.kind === "panels" ? <PanelsDialog key={`${open.tab}:${open.key ?? ""}`} tab={open.tab} panelKey={open.key} onClose={close} />
          : open.kind === "colorMap" ? <MapColourDialog key={open.datasetId} datasetId={open.datasetId} windowId={open.windowId} onClose={close} />
          : open.kind === "pointFormat" ? <PointFormatDialog key={`${open.datasetId}:${open.channel}:${open.row}`} datasetId={open.datasetId} channel={open.channel} row={open.row} onClose={close} />
          : open.kind === "statBar" ? <StatBarDialog key={open.series} series={open.series} onClose={close} />
          : open.kind === "statViolin" ? <StatViolinDialog key={open.label} label={open.label} onClose={close} />
          : open.kind === "statStrip" ? <StatStripDialog key={open.label} label={open.label} onClose={close} />
          : open.kind === "statSig" ? <StatSigDialog mode={open.mode} onClose={close} />
          : open.kind === "statSigHand" ? <StatSigHandDialog key={open.id} mode={open.mode} id={open.id} onClose={close} />
          : open.kind === "statPaired" ? <StatPairedDialog onClose={close} />
          : open.kind === "statBox" ? <StatBoxDialog key={open.label} label={open.label} onClose={close} />
          : open.kind === "polar" ? <PolarDialog part={open.part} onClose={close} />
          : open.kind === "radar" ? <RadarDialog onClose={close} />
          : open.kind === "radarCurve" ? <RadarCurveDialog key={open.channel} channel={open.channel} onClose={close} />
          : open.kind === "smith" ? <SmithDialog onClose={close} />
          : open.kind === "smithCurve" ? <RadarCurveDialog key={open.channel} channel={open.channel} fill={false} onClose={close} />
          : open.kind === "pie" ? <PieDialog labels={open.labels} keys={open.keys} colors={open.colors} slice={open.slice} onClose={close} />
          : open.kind === "colorGradient" ? <ColorGradientDialog onClose={close} />
          : open.kind === "stackCurves" ? <StackCurvesDialog onClose={close} />
          : open.kind === "graphLayer" ? <GraphLayerDialog key={open.id} id={open.id} draft={open.draft} onClose={close} />
          : <PlotTypeGallery onClose={close} />}
        </AppliedContext.Provider>
        </div>
        </FooterSlot.Provider>
        </SubjectSlot.Provider>
        <div ref={setFooter} data-dialog-footer style={{ flex: "0 0 auto", display: "flex", justifyContent: "flex-end" }} />
        {guard.asking && <DiscardBar onKeep={guard.keepEditing} onDiscard={close} />}
      </div>
    </div>
    </DialogSurface>
  );
}
