// The Publication preview's page size + axis tick formats glue (publication-
// figures audit #5). Pure binding helpers — useFigureBuilder.ts sits at its
// size ceiling, so each feature's per-field wiring lives beside it as one call
// (the same move canonicalRegionShades.ts's `regionShadeBindings` made).
//
// The page is the figure's ONE size source of truth, shared with the Page
// setup and Export dialogs: a canonical session edits its draft's
// `plot.view.pageSetup` (applied to the window with the rest of the draft),
// a legacy (mirror-the-live-plot) session edits the live window's page
// directly, and its request carries the page like the Stage export does.

import type { FigureSpec } from "../../../lib/api/figures";
import type { FigureViewState } from "../../../lib/figureDocument";
import { compactOverrides } from "../../../lib/figureOverrides";
import { originWholePageOf } from "../../../lib/originPageScale";
import { marginFractions, pageSizeInches } from "../../../lib/pageGeometry";
import { FIGURE_STYLE_SIZE_CM } from "../../../lib/figurePresets";
import { defaultPageSetup } from "../../../lib/pageGeometry";
import type { PageSetup } from "../../../lib/pagesetup";
import type { AxisFormat } from "../../../lib/types";

/** `pageSetup` + its setter for the preview's Canvas group, and the Origin page the edited figure came from (F-530; read from
 *  the DRAFT's styles, never in a store selector: it is a fresh object each time). A legacy session exports without it. */
export function pageSetupBinding(
  canonicalView: FigureViewState | null,
  setCanonicalView: (patch: Partial<FigureViewState>) => void,
  live: { pageSetup: PageSetup | null; setPageSetup: (next: PageSetup | null) => void },
) {
  return canonicalView
    ? { pageSetup: canonicalView.pageSetup, originPage: originWholePageOf(canonicalView.seriesStyles), setPageSetup: (next: PageSetup) => setCanonicalView({ pageSetup: next }) }
    : { pageSetup: live.pageSetup, originPage: null, setPageSetup: (next: PageSetup) => live.setPageSetup(next) };
}

/** A legacy preview/export request sized by the live window's page, exactly
 *  as `buildFigureSpecForView` sizes the Stage export: figsize in inches, the
 *  margins as outer padding (`page_pad`). No page: the request is unchanged
 *  (the preset's size). */
export function withPageSetup(ps: PageSetup | null | undefined, spec: FigureSpec): FigureSpec {
  if (!ps) return spec;
  const overrides = compactOverrides({ ...(spec.overrides ?? {}), page_pad: marginFractions(ps) });
  return { ...spec, ...pageSizeInches(ps), overrides: overrides ?? undefined };
}

/** F2.3e: axis tick formats are canonical-only PlotView fields — and they
 *  already reach the renderer (figureSpec's x_fmt/y_fmt + secondaryAxisWire's
 *  y2_fmt), so the panel was the only missing piece. y2Fmt null = inherit Y,
 *  the Stage's own rule. Moved out of useFigureBuilder.ts to fund the page
 *  binding above. */
export function tickFormatBindings(setCanonicalView: (patch: Partial<FigureViewState>) => void) {
  return {
    setXFmtCanonical: (next: AxisFormat) => setCanonicalView({ xFmt: next }),
    setYFmtCanonical: (next: AxisFormat) => setCanonicalView({ yFmt: next }),
    setY2FmtCanonical: (next: AxisFormat | null) => setCanonicalView({ y2Fmt: next }),
  };
}

/** A page (an applied Origin page, or a Page setup) overrides the preset's size, so choosing "APS single column" left a 27 cm figure
 *  under a label that read 8.6 cm. The page takes the preset's WIDTH instead and keeps its own aspect (a journal column width is
 *  what the user asked for; the figure's proportions are theirs). No page, or a preset with no size: null (nothing to change). */
export function pageForPreset(ps: PageSetup | null | undefined, preset: string): PageSetup | null {
  const size = FIGURE_STYLE_SIZE_CM[preset];
  if (!ps || !size || !(ps.width > 0) || !(ps.height > 0)) return null;
  return { ...ps, width: size[0], height: Math.round((size[0] * ps.height / ps.width) * 1000) / 1000, unit: "cm", aspectDerived: false };
}

/** `setStyle` that also gives the page the preset's width (`pageForPreset`). */
export function withPresetPage(
  setStyle: (next: string, keepDpi?: boolean) => void,
  page: { pageSetup: PageSetup | null; originPage?: { w: number; h: number } | null; setPageSetup: (next: PageSetup) => void },
): (next: string, keepDpi?: boolean) => void {
  return (next, keepDpi) => {
    setStyle(next, keepDpi);
    // no page of its own: Origin's page (inches) is the size the export has, as CanvasPanel shows it
    const base = page.pageSetup ?? (page.originPage ? { ...defaultPageSetup(), width: page.originPage.w, height: page.originPage.h } : null);
    const resized = pageForPreset(base, next);
    if (resized) page.setPageSetup(resized);
  };
}
