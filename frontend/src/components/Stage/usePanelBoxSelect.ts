// The Select rows box on a multi-panel layout (plan item 22). A box drawn inside one panel selects that panel's own
// points: a facet level's rows on a grid, a segment's rows on an x-break row. The rows are the sheet's, written through
// the row-state model (`setRowSelection`) as the single plot's box is, so the worksheet, Keep only and Exclude follow.
//
// A drag that crosses panels is CLIPPED to the panel it started in (uPlot clamps the box to its own plot area), not
// refused: the part over a neighbour is simply not selected. Layouts whose points cannot be named exactly refuse, with
// the reason: X and channel set. A page of panels, each drawn from its own sheet, selects each panel's rows on ITS sheet
// (`lib/spatialBoxRows.ts`, per-panel windows applied). A grid split by a group or an
// encoding names its rows through each panel's `rowIds` (`lib/encodedPanelRows.ts`), verified point by point, and one
// that greys excluded rows keeps the refusal (its panels carry companion series). A per-channel stack names
// its rows from the panel's own payload, verified against the sheet (`lib/stackBoxRows.ts`),; a server-decimated one is traced through its `rowIds`, and only its drawn points are selected.

import { useCallback, useEffect, useRef } from "react";

import { breakPanelsOf, facetPanelsOf, type Composition } from "../../lib/composition";
import type { FacetPanel } from "../../lib/facet";
import type { PanelBoxPick } from "../../lib/panelBoxRows";
import type { SpatialBoxSource } from "../../lib/panelBoxApply";
import type { PlotPayload } from "../../lib/plotdata";
import type { RowRange } from "../../lib/rowRange";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import type { Dataset } from "../../lib/types";
import { toast } from "../../store/toasts";
import type { PanelBoxHandler, PanelKind } from "./panelBoxSelect";

const SPLIT = "a facet grid split by a group or an encoding is not ready to select from (its panels are not built yet)";

export interface PanelBoxState {
  composition: Composition | null;
  /** The sheet the panels were cut from (the windowed one) and the whole sheet. */
  view: Dataset | null | undefined;
  sheet: Dataset | null | undefined;
  rowRange: RowRange | undefined;
  xKey: number | null;
  hiddenChannels: readonly number[];
  /** The grid is split by a group or an encoding (`useFacetEncoding`, or a group key). */
  split: boolean;
  /** The split grid's panels (`useFacetEncoding`): each names its dataset rows (`rowIds`), checked point by point. */
  encoded?: readonly FacetPanel[] | null;
  /** A page of panels drawn from their own sheets: each panel's rows are its own sheet's (`lib/spatialBoxRows.ts`). */
  spatial?: SpatialBoxSource | null;
}

/** The handler the render legs call with a finished box. Its identity never changes (the legs' build effect must not
 *  rebuild every panel on each render); it reads the latest state through a ref. */
export function usePanelBoxSelect(state: PanelBoxState): PanelBoxHandler {
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  });
  return useCallback((kind: PanelKind, index: number, pick: PanelBoxPick, drawn?: PlotPayload) => {
    const s = latest.current;
    const refuse = (why: string) => toast(`couldn't select those points: ${why}`, "danger");
    if (kind === "spatial") {
      const src = s.spatial;
      if (!drawn || !src) return refuse("that panel is not on the page any more");
      return void runLazy("Selecting points…", () => import("../../lib/panelBoxApply")).then((m) => m.applySpatialBox(drawn, src, index, pick), onLoadFailure);
    }
    if (kind === "stack") {
      if (!drawn || !s.sheet) return refuse("that panel is not on the sheet any more");
      const [sheet, name] = [s.sheet, drawn.series[0]?.label ?? `${index + 1}`];
      return void runLazy("Selecting points…", () => import("../../lib/panelBoxApply")).then(
        (m) => m.applyStackBox(drawn, { sheet, range: s.rowRange, xKey: s.xKey, label: `“${name}”` }, pick),
        onLoadFailure,
      );
    }
    if (kind === "facet" && s.split && !s.encoded?.[index]) return refuse(SPLIT);
    const panel = kind === "facet" && s.split ? s.encoded?.[index] : (kind === "facet" ? facetPanelsOf(s.composition) : breakPanelsOf(s.composition))?.[index];
    if (!panel || !s.view || !s.sheet) return refuse("that panel is not on the sheet any more");
    const [view, offset] = [s.view, s.view === s.sheet ? 0 : (s.rowRange?.from ?? 0)];
    const label = "label" in panel ? `“${panel.label}”` : `segment ${index + 1}`;
    void runLazy("Selecting points…", () => import("../../lib/panelBoxApply")).then(
      (m) => m.applyPanelBox(panel, { view, xKey: s.xKey, offset, hidden: kind === "break" ? s.hiddenChannels : [], label }, pick),
      onLoadFailure,
    );
  }, []);
}
