// Reflectivity fit — the FIGURE TEMPLATE (P2.2): a fit's data + model,
// residual and SLD panels as editable figures (lib/figureDocument.ts) laid
// out on one Figure Page (lib/pageDocument.ts), ready to style and export
// through the existing vector path. Pure: no React, no store.
//
// The figures are LIVE documents bound by id to the datasets "Add fit curves"
// makes (reflFitCurves.ts `curveDatasets`: per channel R, R fit and — when the
// residuals are known — residual; per spin an SLD profile), so nothing is
// copied here. Layout: one column per channel (a PNR pair side by side), rows
// R(Q) / residuals / SLD. Every Q panel carries the SAME x limits — the union
// of the fitted Q ranges — so data, model and residuals share one Q axis on
// the page as they do in the workshop; the SLD row keeps its own depth axis.
// A fit whose residuals are unknown (reflFitResiduals.ts) gets no residual row.

import { maxOf, minOf } from "../../../lib/arrayExtent";
import { createFigureDocument, type FigureDocument } from "../../../lib/figureDocument";
import {
  DEFAULT_LAYOUT,
  DEFAULT_OUTPUT,
  emptyPagePanels,
  PAGE_DOCUMENT_SCHEMA,
  PAGE_DOCUMENT_VERSION,
  type PageDocument,
  type PagePanel,
} from "../../../lib/pageDocument";
import { defaultPlotView } from "../../../lib/plotview";
import type { PlotView } from "../../../lib/plotview";
import { crossLook } from "../../../lib/reflDataSets";
import { DEPTH_LABEL } from "../../../lib/reflDepth";
import type { Weighting } from "./reflFitData";
import { magneticTag, sldGroups, spinName, type CurvesLike } from "./reflFitCurves";
import { channelResiduals, residualUnit } from "./reflFitResiduals";
import { offsetExport } from "../reflworkspace/reflWsExport";
import { seriesColor } from "../../../lib/seriesStyleCycle";

export interface FigureSources {
  /** The fit-curve dataset ids in `curveDatasets`' order: one per channel,
   *  then one per SLD profile. */
  ids: readonly string[];
  curves: CurvesLike;
  weighting: Weighting;
  /** The name the figures and page are called after ("<data> — refl fit #n"). */
  base: string;
}

export interface FigureIdSource {
  figure: () => string;
  page: string;
  now: string;
}

const POINTS = { marker: true, width: 0 } as const;
const Q_LABEL = "Q (Å⁻¹)";

function view(patch: Partial<PlotView>): PlotView {
  return { ...defaultPlotView(), ...patch };
}

export function reflFitFigurePage(src: FigureSources, mint: FigureIdSource): { figures: FigureDocument[]; page: PageDocument } {
  const { curves, weighting, base } = src;
  const chans = curves.channels;
  const many = chans.length > 1;
  const flip = chans.some((c) => c.spin === "+-" || c.spin === "-+");
  const suffix = (spin: string | null, i: number) => (many ? ` (${(flip ? spinName(spin) : spin) ?? `channel ${i + 1}`})` : "");
  const qs = chans.flatMap((c) => c.q);
  const xLim: [number, number] | null = qs.length ? [minOf(qs), maxOf(qs)] : null;
  const figures: FigureDocument[] = [];
  const groups = sldGroups(curves.sld);
  // Several data sets: ONE R(Q) panel with the sets offset by decades and ONE residual strip, as on screen.
  const mags = curves.magnetic ?? [];
  const offset = chans.length > 1 && src.ids.length > chans.length + groups.length + mags.length ? offsetExport(curves, weighting) : null;
  const make = (datasetId: string, name: string, v: PlotView): string => {
    const doc = createFigureDocument({ id: mint.figure(), name, datasetId, view: v });
    figures.push(doc);
    return doc.id;
  };

  if (offset) return offsetPage(src, mint, offset, groups, make, figures, xLim);
  const magneticRows = magneticFigures(src, groups.length, make);

  // The uncertainty column of a curve dataset sits after R, R fit and the residual (reflFitCurves.ts).
  const errKeys = (c: (typeof chans)[number]): Record<number, number> =>
    c.dr && c.dr.length === c.q.length ? { 0: channelResiduals(c, weighting) !== null ? 3 : 2 } : {};
  const rRow = chans.map((c, i) =>
    make(
      src.ids[i],
      `${base} R(Q)${suffix(c.spin, i)}`,
      view({
        yKeys: [0, 1],
        yScale: "log",
        xLim,
        xAxisLabel: Q_LABEL,
        yAxisLabel: "R",
        errKeys: errKeys(c),
        seriesStyles: { 0: { ...POINTS } },
        seriesLabels: { 0: "data", 1: curves.sld.some((p) => p.stack) ? "mixed model" : "model" },
      }),
    ),
  );
  const withResiduals = chans.length > 0 && chans.every((c) => channelResiduals(c, weighting) !== null);
  const residualRow = withResiduals
    ? chans.map((c, i) =>
        make(
          src.ids[i],
          `${base} residuals${suffix(c.spin, i)}`,
          view({
            yKeys: [2],
            xLim,
            xAxisLabel: Q_LABEL,
            yAxisLabel: `residual (${residualUnit(weighting)})`,
            refLines: [{ id: "zero", axis: "y", value: 0 }],
            seriesStyles: { 2: { ...POINTS } },
            showLegend: false,
          }),
        ),
      )
    : [];
  const manySld = groups.length > 1;
  const sldRow = magneticRows ? [] : groups.map((g, j) =>
    make(
      src.ids[chans.length + j],
      `${base} SLD${g.stacked ? (g.spin ? ` (${g.spin})` : "") : manySld ? ` (${g.spin ?? j + 1})` : ""}`,
      view({
        yKeys: g.cols.map((_, k) => k),
        xAxisLabel: DEPTH_LABEL,
        yAxisLabel: "SLD (Å⁻²)",
        showLegend: g.stacked,
        ...(g.stacked ? { seriesLabels: Object.fromEntries(g.cols.map((c, k) => [k, c.label])) } : {}),
      }),
    ),
  );

  const rows = [rRow, residualRow, ...(magneticRows ?? [sldRow])].filter((row) => row.length > 0);
  const cols = Math.max(1, ...rows.map((row) => row.length));
  const panels: PagePanel[] = emptyPagePanels(Math.max(1, rows.length), cols);
  rows.forEach((row, r) => row.forEach((figureId, c) => (panels[r * cols + c] = { figureId, label: null, title: null })));
  const page: PageDocument = {
    schema: PAGE_DOCUMENT_SCHEMA,
    version: PAGE_DOCUMENT_VERSION,
    id: mint.page,
    name: `${base} — fit figure`,
    rows: Math.max(1, rows.length),
    cols,
    panels,
    output: { ...DEFAULT_OUTPUT },
    layout: { ...DEFAULT_LAYOUT, alignLabels: true },
    createdAt: mint.now,
    modifiedAt: mint.now,
  };
  return { figures, page };
}

/** A tilted or spin-flip fit draws its SLD as refl1d does: the nuclear and magnetic SLD in one figure and the
 *  magnetisation angle in its own (the two spin profiles hide the part of the magnetisation across the field).
 *  The worksheets sit after the SLD profiles in `src.ids` (reflFitCurves.ts). Null for any other fit. */
function magneticFigures(
  src: FigureSources,
  groups: number,
  make: (datasetId: string, name: string, v: PlotView) => string,
): string[][] | null {
  const mags = src.curves.magnetic ?? [];
  if (mags.length === 0) return null;
  const at = (i: number): string => src.ids[src.curves.channels.length + groups + i];
  const tag = (i: number): string => magneticTag(mags, mags[i], i);
  const sld = mags.map((_, i) =>
    make(at(i), `${src.base} SLD${tag(i)}`, view({ yKeys: [0, 1], xAxisLabel: DEPTH_LABEL, yAxisLabel: "SLD (Å⁻²)", seriesLabels: { 0: "nuclear", 1: "magnetic" } })),
  );
  const angle = mags.map((_, i) =>
    make(at(i), `${src.base} magnetisation angle${tag(i)}`, view({ yKeys: [2], xAxisLabel: DEPTH_LABEL, yAxisLabel: "angle from the guide field (°)", showLegend: false })),
  );
  return [sld, angle];
}

/** The page of several offset data sets: R(Q) (data points, fit lines, set k at x10^-k), the residual strip with a
 *  zero line per set, then the SLD profiles. The worksheet is the one reflWsExport.ts built, the last of `src.ids`. */
function offsetPage(
  src: FigureSources,
  mint: FigureIdSource,
  off: NonNullable<ReturnType<typeof offsetExport>>,
  groups: ReturnType<typeof sldGroups>,
  make: (datasetId: string, name: string, v: PlotView) => string,
  figures: FigureDocument[],
  xLim: [number, number] | null,
): { figures: FigureDocument[]; page: PageDocument } {
  const { base, curves, weighting } = src;
  const id = src.ids[src.ids.length - 1];
  const sets = off.sets;
  // One colour per data set; the cross section is the mark (lib/reflDataSets.ts), the same as on screen.
  const style = (s: (typeof sets)[number], marker: boolean) => {
    const look = crossLook(s.spin);
    return {
      color: seriesColor(s.index),
      ...(marker ? { ...POINTS, markerShape: look.shape, markerFill: look.hollow ? ("hollow" as const) : ("solid" as const) } : { width: look.width, ...(look.dash.length ? { line: look.dash[0] > 4 ? ("dashed" as const) : ("dotted" as const) } : {}) }),
    };
  };
  const rKeys = sets.flatMap((s) => [s.dataKey, s.fitKey]);
  const rRow = [
    make(id, `${base} R(Q)`, view({
      yKeys: rKeys,
      yScale: "log",
      xLim,
      xAxisLabel: Q_LABEL,
      yAxisLabel: "R (each data set a decade lower than the one before)",
      legendPos: "ne", // R falls with Q: the high-Q, high-R corner is the empty one
      errKeys: Object.fromEntries(sets.flatMap((s) => (s.errKey == null ? [] : [[s.dataKey, s.errKey]]))),
      seriesStyles: Object.fromEntries(sets.flatMap((s) => [[s.dataKey, style(s, true)], [s.fitKey, style(s, false)]])),
      seriesLabels: Object.fromEntries(sets.flatMap((s) => [[s.dataKey, s.label], [s.fitKey, `${s.label} fit`]])),
    })),
  ];
  const withRes = sets.every((s) => s.residualKey != null);
  const residualRow = withRes
    ? [
        make(id, `${base} residuals`, view({
          yKeys: sets.map((s) => s.residualKey as number),
          xLim,
          xAxisLabel: Q_LABEL,
          yAxisLabel: `residual (${off.unit ?? residualUnit(weighting)}), shifted by ${off.step}`,
          refLines: off.zeros.map((v, i) => ({ id: `zero-${i}`, axis: "y" as const, value: v })),
          seriesStyles: Object.fromEntries(sets.map((s) => [s.residualKey as number, style(s, true)])),
          showLegend: false,
        })),
      ]
    : [];
  const manySld = groups.length > 1;
  const magneticRows = magneticFigures(src, groups.length, make);
  const sldRow = magneticRows ? [] : groups.map((g, j) =>
    make(
      src.ids[curves.channels.length + j],
      `${base} SLD${g.stacked ? (g.spin ? ` (${g.spin})` : "") : manySld ? g.tag || ` (${j + 1})` : ""}`,
      view({
        yKeys: g.cols.map((_, k) => k),
        xAxisLabel: DEPTH_LABEL,
        yAxisLabel: "SLD (Å⁻²)",
        showLegend: g.stacked,
        ...(g.stacked ? { seriesLabels: Object.fromEntries(g.cols.map((c, k) => [k, c.label])) } : {}),
      }),
    ),
  );
  const rows = [rRow, residualRow, ...(magneticRows ?? [sldRow])].filter((row) => row.length > 0);
  const cols = Math.max(1, ...rows.map((row) => row.length));
  const panels: PagePanel[] = emptyPagePanels(Math.max(1, rows.length), cols);
  rows.forEach((row, r) => row.forEach((figureId, c) => (panels[r * cols + c] = { figureId, label: null, title: null })));
  const page: PageDocument = {
    schema: PAGE_DOCUMENT_SCHEMA,
    version: PAGE_DOCUMENT_VERSION,
    id: mint.page,
    name: `${base} — fit figure`,
    rows: Math.max(1, rows.length),
    cols,
    panels,
    output: { ...DEFAULT_OUTPUT },
    layout: { ...DEFAULT_LAYOUT, alignLabels: true },
    createdAt: mint.now,
    modifiedAt: mint.now,
  };
  return { figures, page };
}
