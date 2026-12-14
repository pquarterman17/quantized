// The Stage views the single-figure export does NOT reproduce, made explicit.
//
// "Export figure…", "Copy figure" and "Send figure to report" all post one
// `FigureSpec` (`lib/figureSpecStage.buildStageFigureSpec`). One view draws
// something that request cannot carry, and used to export silently without
// it: the per-channel STACK (`stackMode`; PlotStage mounts MultiPanelStage)
// and an Origin spatial arrangement under it — the request is one overlaid
// plot. The magnifier inset rides the request (`overrides.inset`,
// lib/inset.ts), a dual-Y one included, and the export draws it as the
// screen does, so it never asks.
// "Export figure…", "Export PDF…" and "Export SVG…" draw an imported multi-panel page as its panels (`lib/exportPageCommand`) and
// never reach this for one; "Export figure…" now draws a plain per-channel stack as its own panels on
// the figure-page route (`lib/stackPageExport.ts`) and never reaches this
// for one; Copy figure and Send to report still post the one request, so for
// them (and a spatial page under the stack) the export says what
// it will produce and lets the user cancel (owner rule: silent wrong output
// is the bug). Views that DO export faithfully never ask: polar
// (`lib/polarFigureSpec.ts`), facets (the spec carries `facets`) and an x-break
// (the flat figure plus `x_breaks`, by design). Stat mode routes to the stat
// stage's own export first (`lib/statStageBridge.ts`); reaching this XY
// request in stat mode means no stat stage was there to route to, so it asks.
// Imported only by lazily-loaded export modules.

import type { FigureSpec } from "./api/figures";
import { spatialPanelsOf, type Composition } from "./composition";
import { askConfirm } from "../store/confirmDialog";

export interface ScreenOnlyView {
  polarMode: boolean;
  statMode: boolean;
  stackMode: boolean;
  composition: Composition | null;
}

export const STACK_EXPORT_NOTICE = "Stacked panels are screen-only, so this exports one overlaid plot.";
/** A multi-panel page (an imported Origin page of layers): "Export figure…" draws every panel (`lib/exportPageCommand`); a copy or a
 *  report block carries one request, so it would be one plot of the dataset's columns, not the page. */
export const PAGE_EXPORT_NOTICE = "This page's panels can't be carried as one picture, so this makes one overlaid plot of the dataset's columns, not the page. Export figure… draws every panel.";
export const STAT_EXPORT_NOTICE = "The statistics plot isn't ready to export, so this exports the data as an XY plot.";

/** The one-sentence notice for a view whose export differs from the screen,
 *  or null when the export is what the screen shows. */
export function screenOnlyExportNotice(st: ScreenOnlyView, spec: FigureSpec): string | null {
  if (st.polarMode || spec.polar) return null;
  if (st.statMode) return STAT_EXPORT_NOTICE;
  if (spec.facets) return null;
  const composition = st.composition ?? null; // a partial store snapshot may omit it
  // Only the WIRE's breaks count: a cached break whose rows were excluded away
  // no longer draws on screen (`useEffectiveComposition`), so it says nothing.
  if (spec.overrides?.x_breaks?.length) return null;
  // PlotStage's stack gate (`multiPanelShowing`): two or more series, or a spatial page.
  if (st.stackMode && (spatialPanelsOf(composition)?.length ?? 0) >= 2) return PAGE_EXPORT_NOTICE;
  const series = spec.y_keys?.length ?? spec.dataset.labels.length;
  return st.stackMode && series >= 2 ? STACK_EXPORT_NOTICE : null;
}

/** Ask before exporting a screen-only view; true = go ahead (also when there
 *  is nothing to say). */
export async function confirmScreenOnlyExport(
  st: ScreenOnlyView,
  spec: FigureSpec,
  verb: "Export" | "Copy" | "Send",
): Promise<boolean> {
  const notice = screenOnlyExportNotice(st, spec);
  return notice === null || askConfirm("Not what the screen shows", notice, `${verb} anyway`);
}
