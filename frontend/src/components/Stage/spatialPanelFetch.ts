// One spatial Origin panel's fetched series plus its error bars, for
// `useMultiPanelStage`'s spatial mode. Extracted from that hook (a pinned
// module) so it could take on F4.2c (a): each panel draws its dataset's
// excluded and filter-dropped rows as every other plot does, following the
// app-wide "Excluded rows" mode (`plotdata.maskExcludedPayload`: hidden, or
// kept as muted "(left out)" companions). It used to draw them as ordinary
// data while "Export page…" left them out; the export now asks greyed or
// omitted (`lib/exportPageCommand.ts`), so the page shows what it exports.

import { resolveSecondaryAxis, secondaryAxisFromPanel } from "../../lib/axisspec";
import { buildErrorColumns, buildErrorSpans, type ErrorSpan } from "../../lib/errorbars";
import { spatialPlottedChannels, type SpatialPanel } from "../../lib/multipanel";
import {
  DECIMATE_MIN_POINTS,
  decimationRequestEligible,
  defaultDecimateWidthHint,
  errorBindingsApplyToPlotted,
} from "../../lib/plotDecimate";
import { channelModelingType } from "../../lib/modeling";
import { bridgeUnmeasured } from "../../lib/measuredRows";
import { categoricalXPayload, fetchPlot, maskExcludedPayload, type PlotPayload } from "../../lib/plotdata";
import { blocksDecimation, loadMarks, marks } from "../../lib/marksLoader";
import { droppedRows, hiddenOnPlot } from "../../lib/rowstate";
import type { Dataset, DefaultTrace } from "../../lib/types";
import type { ExcludedDisplay } from "../../store/useApp";

/** One spatial panel's fetched series plus its own error-bar map (built at
 *  fetch time — needs the panel's full DataStruct, not just the plotted
 *  payload). */
export interface SpatialFetch {
  payload: PlotPayload;
  errorBars: Map<number, (number | null)[]>;
  /** Origin's asymmetric / X error bars (`SpatialPanel.errors`), same keying. */
  errorSpans: Map<number, ErrorSpan[]>;
}

/** Fetch panel `p` over its own dataset `ds` (the caller triggers a lazy
 *  book's full-data fetch). */
export async function fetchSpatialPanel(
  p: SpatialPanel,
  ds: Dataset,
  defaultTrace: DefaultTrace | undefined,
  excludedDisplay: ExcludedDisplay,
): Promise<SpatialFetch> {
  // Item A (PNR.opj Book14 Graph11 repro): drop this panel's Origin-
  // hidden channels (a "Y-error" column like dSA) from what's actually
  // fetched/plotted — the spatial grid's decoded legend is static and
  // cannot keep them toggle-able, unlike the single-plot path (see
  // `multipanel.spatialPlottedChannels`'s doc). y2Keys is filtered the
  // same way for consistency, though a hidden channel is never itself
  // curve-bound to y2 in practice.
  const plottedChannels = spatialPlottedChannels(p);
  // #54 pass B: the plotted∩y2 intersection comes from the shared
  // resolver, the same one both export paths use — `y2_keys` is a set
  // membership marker on the wire (lib/plotdata's `new Set(y2Keys)`),
  // so this is the identical selection expressed once instead of thrice.
  const y2 =
    resolveSecondaryAxis(plottedChannels, secondaryAxisFromPanel(p), {
      scale: p.yLog ? "log" : "linear",
      fmt: { mode: "auto", digits: 2 },
    })?.keys ?? null;
  // The mask indexes dataset rows, so a panel with dropped rows is never
  // server-decimated (a bucketed payload's rows are not the dataset's).
  const dropped = droppedRows(ds);
  // A panel carrying a merged y2 overlay (decode-plan #36 residual —
  // `originFigures.resolveSpatialPanels`) passes its OWN y2Keys so the
  // fetched payload tags those series `axis: 1`, same as the single-
  // plot double-Y apply.
  // P3.4: same size/error-bar/scatter gate as the plain-stack fetch,
  // evaluated per-panel (each panel owns its own dataset + err
  // bindings). No overlay-companion concept here either.
  const panelDecimateWidth =
    dropped.size === 0 &&
    ds.data.time.length > DECIMATE_MIN_POINTS &&
    decimationRequestEligible({
      defaultTrace,
      hasErrorBars: Object.keys(p.errKeys ?? {}).length > 0,
      hasErrorSpans: !!p.errors?.length || errorBindingsApplyToPlotted(ds.errorRoles, plottedChannels, { xErrorRenders: false }),
      hasColorByColumns: blocksDecimation(Object.values(p.seriesStyles ?? {}), ds.data.time.length), // a histogram bins every row
    })
      ? defaultDecimateWidthHint()
      : null;
  const fetchedRaw = await fetchPlot(ds.data, p.yLog, p.xLog, plottedChannels, y2, p.xKey, panelDecimateWidth, null, null, undefined, ds.columnProps);
  const fetched = bridgeUnmeasured(fetchedRaw, plottedChannels, ds.data); // a SIMS element: its own measured points, the filled rows joined across
  // a text X (an Origin text column, a picked Category) names its levels on the panel as the single plot and the export do
  const leveled = categoricalXPayload(fetched, ds.data, p.xKey, p.xKey != null ? channelModelingType(ds, p.xKey) : "continuous");
  const masked = maskExcludedPayload(leveled, dropped, excludedDisplay, hiddenOnPlot(ds));
  const styles = p.seriesStyles ?? {};
  if (plottedChannels.some((ch) => styles[ch]?.hist)) await loadMarks(); // F-255: a histogram panel bins its columns (lazy chunk)
  return {
    payload: marks()?.withHistograms(masked, plottedChannels, styles) ?? masked,
    // Error-bar magnitudes for THIS panel's own dataset/designations
    // (`originFigures.figureChannelSelection` populated `p.errKeys`),
    // keyed to the SAME plottedChannels order the payload's series
    // are in.
    errorBars: buildErrorColumns(ds.data, plottedChannels, p.errKeys ?? {}),
    errorSpans: buildErrorSpans(ds.data, plottedChannels, p.errors ?? []),
  };
}

/** The text size (px) and the top room (px) of an empty cell's note: the note stands below the panel's own label ("(a)", in the cell's top-left
 *  corner) and its wrapped text fits the rest of the cell, shrinking to 7 px before it is cut. */
export function emptyNoteFit(text: string, width: number, height: number, base = 12): { font: number; top: number } {
  let font = base;
  for (; font > 7; font -= 1) {
    const top = Math.round(font * 2.4); // the label's row
    const perLine = Math.max(4, Math.floor((width - 12) / (font * 0.64)));
    const lines = Math.ceil(text.length / perLine);
    if (lines * font * 1.35 <= height - top - 2) return { font, top };
  }
  return { font, top: Math.round(font * 2.4) };
}

/** The note an EMPTY spatial cell shows (`SpatialPanel.emptyNote`: a layer whose recorded curves are all left out keeps its place on the page and
 *  draws nothing, ledger R-36), worded like the single plot's `EmptyGraphNotice`. It fills the plot frame (`over`, the plot's own area) and is
 *  clear of the panel's label in the corner: its text size and top room follow the frame's size (`emptyNoteFit`), now and whenever it changes. */
export function spatialEmptyNote(text: string, over?: HTMLElement): HTMLDivElement {
  const note = document.createElement("div");
  note.className = "qzk-ds-meta qzk-spatial-empty-note";
  note.setAttribute("role", "status");
  Object.assign(note.style, { position: "absolute", inset: "0", display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none", textAlign: "center", overflow: "hidden", boxSizing: "border-box", padding: over ? "0 6px" : "0 12%" });
  note.textContent = text;
  if (!over) return note;
  const refit = () => {
    const w = over.clientWidth, h = over.clientHeight;
    if (w <= 0 || h <= 0) return;
    const fit = emptyNoteFit(text, w, h);
    Object.assign(note.style, { padding: `${fit.top}px 6px 2px`, fontSize: `${fit.font}px`, lineHeight: "1.35" });
  };
  refit();
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(refit).observe(over);
  return note;
}
