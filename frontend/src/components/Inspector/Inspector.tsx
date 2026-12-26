// Right panel: stacked collapsible Cards. Corrections posts to
// /api/corrections/apply via the store. Appearance lives in the title-bar menu.
//
// UX-A: the Inspector follows the context and the selection, like Figma's
// properties panel or Prism's Format Graph sheet —
// - an empty project shows a short hint, not a wall of cards that need data;
// - the Worksheet (and Workflow / Analysis) tabs show only the data cards;
// - on the Plot tab a Selection section comes first; the cards follow in ONE
//   fixed order (lib/inspectorSections), and the card for the selected curve /
//   axis / annotation / shape is opened and scrolled into view, not moved;
// - which cards the user opened is remembered per context (CardStateContext +
//   store/inspectorCards), across reloads.

import { Fragment, useEffect, useRef, type ReactNode } from "react";

import AnnotationsCard from "./AnnotationsCard";
import AxesCard from "./AxesCard";
import ChannelsCard from "./ChannelsCard";
import ErrorRolesCard from "./ErrorRolesCard";
import CorrectionsCard from "./CorrectionsCard";
import InspectorResizer from "./InspectorResizer";
import InspectorSelection from "./InspectorSelection";
import LegendCard from "./LegendCard";
import MacroCard from "./MacroCard";
import MapCard from "./MapCard";
import MetadataCard from "./MetadataCard";
import NotesCard from "./NotesCard";
import OriginProvenanceCard from "./OriginProvenanceCard";
import PlotObjectsCard from "./PlotObjectsCard";
import RefLinesCard from "./RefLinesCard";
import FitOverlaysCard from "./FitOverlaysCard";
import PointLabelsCard from "./PointLabelsCard";
import RegionShadesCard from "./RegionShadesCard";
import SeriesStyleCard from "./SeriesStyleCard";
import ShapesCard from "./ShapesCard";
import StatsCard from "./StatsCard";
import TitlesCard from "./TitlesCard";
import { useLiveEditRun } from "../../store/liveEditRun";
import { useInspectorCardState } from "./useInspectorCardState";
import { lazyRegion } from "../../lib/lazyRegion";
import { folderPathLabel } from "../../lib/foldertree";
import { objectEditorIsPopup } from "../../lib/objectEditorMode";
import { DATA_CARDS, DATA_SECTION, INSPECTOR_ORDER, PLOT_CARDS, SELECTION_SECTION } from "../../lib/inspectorSections";
import { PanelPinButton } from "../Shell/PanelPinButton";
import { usePanelOverlay } from "../../store/panelLayout";
import { CardStateContext } from "../primitives/cardState";
import { selectionKey, usePlotSelection } from "../../store/plotSelection";
import { useExclusiveSelection, useSelectionGuards } from "../../store/plotSelectionHooks";
import { useActiveDataset, useApp } from "../../store/useApp";

// Lazy: it only has something to say after an import that made a decision.
const ImportExplanationCard = lazyRegion(() => import("./ImportExplanationCard"), "import notes");
const MapStyleCard = lazyRegion(() => import("../workshops/windowlayout/MapStyleCard"), "2-D map");

export default function Inspector() {
  return (
    <>
      <InspectorBody />
      <InspectorResizer />
    </>
  );
}

/** The title row: the name and the pin that docks the Inspector or folds it to its strip. In a layout window the
 *  window already says "Format", so CSS hides the name there (windowlayout.css). */
function InspectorHead() {
  return (
    <div className="qzk-insp-head">
      <span className="qzk-insp-title">Format panel</span>
      <PanelPinButton panel="right" />
    </div>
  );
}

function InspectorBody() {
  const live = useLiveEditRun();
  const active = useActiveDataset();
  // "Folder › Subfolder" breadcrumb for the active dataset (GUI_INTERACTION
  // #13 sub-item 2) — the Inspector is the Library's existing selection-
  // details surface, so the caption lives here rather than a new panel.
  const folders = useApp((s) => s.folders);
  const breadcrumb = active ? folderPathLabel(folders, active.folderId) : undefined;
  const stageTab = useApp((s) => s.stageTab);
  // Windows mode has no Map tab (WORKSPACE_LAYOUT_PLAN P5): its 2-D map card is the lazy MapStyleCard,
  // bound to the map window in use. Classic never reads this (it shows the card on the Map tab).
  const windowsMode = useApp((s) => s.layoutMode === "windows");
  const hasData = useApp((s) => s.datasets.length > 0);
  const ctx = hasData ? stageTab : "empty";
  const plotTab = ctx === "plot";

  useExclusiveSelection();
  useSelectionGuards();
  const sel = usePlotSelection((s) => s.sel);
  const annotationId = useApp((s) => s.selectedAnnotationId);
  const shapeId = useApp((s) => s.selectedShapeId);
  // The card the selection points at (Plot tab only): it is opened and
  // scrolled into view. A legend's controls sit in the Selection section.
  // In popup mode (lib/objectEditorMode.ts) a curve or axis has no card of its own to hoist.
  const popup = objectEditorIsPopup();
  // A strip icon asks for one section (store/panelLayout.ts): that card is opened the same way.
  const requested = usePanelOverlay((o) => (o.panel === "right" ? o.section : null));
  const requestSeq = usePanelOverlay((o) => o.seq);
  const selectionFocus = !plotTab
    ? null
    : annotationId
      ? "Annotations"
      : shapeId
        ? "Shapes"
        : popup
          ? null
          : sel?.kind === "series"
            ? "Series style"
            : sel?.kind === "axis"
              ? "Axes"
              : null;
  const focus = requested && requested !== DATA_SECTION ? requested : selectionFocus;
  const selectionKeyed = plotTab ? (annotationId ? `a:${annotationId}` : shapeId ? `s:${shapeId}` : selectionKey(sel)) : "";
  const focusKey = requested ? `request:${requestSeq}` : selectionKeyed;
  const cardState = useInspectorCardState(ctx, focus, focusKey);
  // A new selection: bring a selected curve's style row into view — "nearest",
  // so the panel moves only when the row is out of view (the focused card's
  // own reveal does the same for the card). Runs after the cards' effects.
  const asideRef = useRef<HTMLElement>(null);
  // A strip icon's drop-over: Data goes to its heading, Selection to the top; a card's own reveal brings it up.
  useEffect(() => {
    const aside = asideRef.current;
    if (!requested || !aside) return;
    if (requested === DATA_SECTION) aside.querySelector(".qzk-inspector-group")?.scrollIntoView?.({ block: "start" });
    else if (requested === SELECTION_SECTION) aside.scrollTop = 0;
  }, [requested, requestSeq]);
  useEffect(() => {
    if (focusKey) asideRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [focusKey]);

  if (!hasData) {
    return (
      <aside className="qzk-inspector" aria-label="Format panel">
        <InspectorHead />
        <section className="qzk-inspector-empty" aria-label="Nothing to inspect">
          <strong>Nothing to inspect yet</strong>
          <p className="qzk-helptext">
            Import data or drop files into the Library. Then click a curve, axis or legend on the graph and its
            properties appear here.
          </p>
        </section>
      </aside>
    );
  }

  const seriesChannel = sel?.kind === "series" ? sel.channel : undefined;
  // Listed by id; INSPECTOR_ORDER alone decides where each one sits.
  const onMap = stageTab === "map";
  const cards: Record<string, ReactNode> = {
    Axes: <AxesCard />,
    "2-D map": (
      <>
        {onMap && !windowsMode && <MapCard />}
        {windowsMode && <MapStyleCard />}
      </>
    ),
    "Plot objects": <PlotObjectsCard />,
    // Line/Scatter/marker controls style XY curves; a map draws none (figures audit #18).
    "Series style": !onMap && !popup && <SeriesStyleCard active={active} selectedChannel={seriesChannel} />,
    "Point labels": !onMap && <PointLabelsCard />,
    Channels: <ChannelsCard active={active} />,
    "Titles & labels": <TitlesCard />,
    Legend: <LegendCard />,
    "Fit overlays": !onMap && <FitOverlaysCard />,
    "Reference lines": <RefLinesCard />,
    "Region shades": <RegionShadesCard />,
    Annotations: <AnnotationsCard />,
    Shapes: <ShapesCard />,
    Notes: <NotesCard active={active} />,
    "Error columns": <ErrorRolesCard active={active} />,
    // SILENT_STATE_CORRUPTION_PLAN #10: a derived worksheet's corrections
    // are its pipeline recipe, re-run from its source by
    // `recomputeDerivedSheet`. Correcting one from this card rebuilt it from
    // the sheet's cached copy of the source instead of the source's current
    // data. store/corrections.ts refuses it outright (the class fix, covering
    // the bulk/pipeline/baseline callers too); hiding the card here is the
    // instance fix, so the affordance isn't offered at all rather than
    // offered and refused.
    Corrections: !active?.derivedFrom && <CorrectionsCard key={active?.id ?? "none"} active={active} />,
    "Channel statistics": <StatsCard active={active} />,
    "How this was imported": <ImportExplanationCard active={active} />,
    Metadata: <MetadataCard active={active} />,
    "Origin provenance": <OriginProvenanceCard active={active} />,
    "Macro recorder": <MacroCard />,
  };
  const plotLike = plotTab || ctx === "map";
  const shown = INSPECTOR_ORDER.filter((id) => plotLike || !PLOT_CARDS.has(id));
  const dataStart = plotLike ? DATA_CARDS[0] : null;

  return (
    <aside ref={asideRef} className="qzk-inspector" aria-label="Format panel" data-context={ctx} {...live}>
      <CardStateContext.Provider value={cardState}>
        <InspectorHead />
        {breadcrumb && (
          <div className="qzk-ds-breadcrumb" title={breadcrumb}>
            {breadcrumb}
          </div>
        )}

        {plotTab && active && <InspectorSelection active={active} />}

        {shown.map((id) => (
          <Fragment key={id}>
            {id === dataStart && <h3 className="qzk-inspector-group">Data</h3>}
            {cards[id]}
          </Fragment>
        ))}
      </CardStateContext.Provider>
    </aside>
  );
}
