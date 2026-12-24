// Pie / doughnut workshop — state hook (the ternary workshop's shape). Owns
// the label pick, the value columns (one ring each), the hole, title and
// export format; derives ONE request from the active dataset's ANALYSIS view,
// previews it through the route as a PNG and exports that same request.
// An applied Origin pie / doughnut figure hands its columns and hole over
// through lib/piePending. Wedge colours are the theme's series tokens
// (`--series-N`), resolved to hex for matplotlib.

import { useEffect, useMemo, useState } from "react";

import { postDownload } from "../../../lib/api/http";
import { resolveToHex } from "../../../lib/color";
import { stemFromName } from "../../../lib/exportActive";
import { takePie } from "../../../lib/piePending";
import type { PieWedge } from "../../../lib/pieOptions";
import { measuredAnalysisData } from "../../../lib/measuredCut";
import { cssVar, SERIES_VARS } from "../../../lib/seriesStyleCycle";
import { savedPieOptions } from "../../../store/pieActions";
import { useActiveDataset, useApp } from "../../../store/useApp";
import type { AuxColumn } from "../ternary/auxColumns";
import { useFollowColumnPicks } from "../useFollowColumnPicks";
import { defaultPieLabels, defaultPieValue, pieLabelColumns, pieValueColumns } from "./pieLabels";
import { pieKeys } from "../../../lib/pieOptions";
import { exportAuxFigure } from "../ternary/auxFigureExport";
import type { FigurePreview } from "../ternary/auxFigurePreview";
import { usePieMap } from "./usePieMap";
import type { AuxFigureFormat } from "../ternary/AuxFigureFrame";
import { buildPieRequest, droppedPieRows, type PiePicks } from "./pieRequest";
import { AUX_EXPORT_FORMATS, exportFormatFor } from "../../../lib/exportPrefs";

export interface PieState {
  hasData: boolean;
  /** The columns "Labels" offers, by name (X, channels, text columns), and the ones a ring can take. */
  columns: AuxColumn[];
  valueColumns: AuxColumn[];
  picks: PiePicks;
  setLabels: (index: number) => void;
  /** Replace ring `k`'s column; `null` removes that ring. */
  setRing: (k: number, index: number | null) => void;
  addRing: () => void;
  setHole: (hole: number) => void;
  title: string;
  setTitle: (title: string) => void;
  fmt: AuxFigureFormat;
  setFmt: (fmt: AuxFigureFormat) => void;
  notice: string | null;
  problem: string | null;
  preview: FigurePreview;
  /** The saved options (`PlotView.pie`, validated where read) and where each wedge stands in the preview. */
  options: unknown;
  wedges: PieWedge[];
  /** The categories in order and their default colours, for the popup. */
  labels: string[];
  /** The key of each slice's saved style (`pieKeys`). */
  keys: string[];
  colors: string[];
  exportNow: () => Promise<void>;
}

const NO_ROWS = "No row has a drawable value.";
/** matplotlib's own colour cycle, for a pie drawn without theme colours. */
const DEFAULT_CYCLE = ["#1f77b4", "#ff7f0e", "#2ca02c", "#d62728", "#9467bd", "#8c564b", "#e377c2", "#7f7f7f", "#bcbd22", "#17becf"];

/** The theme's series colours as hex (null when the browser cannot resolve them). */
export function themeSeriesHex(): string[] | null {
  const out = SERIES_VARS.map((v) => resolveToHex(cssVar(v)));
  return out.every((c): c is string => !!c) ? out : null;
}

export function usePie(): PieState {
  const active = useActiveDataset();
  const data = useMemo(() => measuredAnalysisData(active), [active]);
  const activeId = active?.id ?? null;
  const activeName = active?.name ?? "";
  const columns = useMemo(() => (data ? pieLabelColumns(data) : []), [data]);
  const valueColumns = useMemo(() => (data ? pieValueColumns(data) : []), [data]);
  const columnProps = active?.columnProps;
  const [picks, setPicks] = useState<PiePicks>({ labels: -1, values: [0], hole: 0 });
  const [title, setTitle] = useState("");
  const [fmt, setFmt] = useState<AuxFigureFormat>(() => exportFormatFor(AUX_EXPORT_FORMATS) as AuxFigureFormat);
  const colors = useMemo(() => themeSeriesHex(), []);
  const options = useApp((s) => s.pie);

  useEffect(() => {
    if (!data) return;
    // An applied Origin pie names its label / value columns and hole (lib/piePending).
    const req = takePie(activeId);
    setPicks(req ? { labels: req.labels, values: req.values, hole: req.hole } : { labels: defaultPieLabels(data), values: [defaultPieValue(data)], hole: 0 });
    setTitle(activeName);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `data` omitted: reset on a dataset switch only, not a row-state edit
  }, [activeId, activeName]);
  // A column added/removed under a pick follows it by label; a lost ring is dropped.
  useFollowColumnPicks(active, (follow) => setPicks((p) => {
    const values = p.values.map(follow).filter((v): v is number => v !== null);
    return { ...p, labels: follow(p.labels) ?? -1, values: values.length || !data ? values : [defaultPieValue(data)] };
  }));

  const stem = stemFromName(activeName);
  const built = useMemo(
    () => (data ? buildPieRequest(data, picks, { title, filename: `${stem}-pie`, colors, options, columnProps }) : null),
    [data, picks, title, stem, colors, options, columnProps],
  );
  const map = usePieMap(built?.spec ?? null);
  const { wedges, ...preview } = map;

  const exportNow = () =>
    exportAuxFigure({
      build: (view, s) => buildPieRequest(view, picks, { title, filename: `${s}-pie`, colors, options: savedPieOptions(), columnProps }).spec,
      send: (spec, signal) => postDownload("/api/export/pie-figure", { ...spec, fmt }, `${spec.filename}.${fmt}`, signal),
      empty: NO_ROWS,
    });

  return {
    hasData: !!data,
    columns,
    valueColumns,
    picks,
    setLabels: (labels) => setPicks((p) => ({ ...p, labels })),
    setRing: (k, index) =>
      setPicks((p) => {
        const values = index === null ? p.values.filter((_, i) => i !== k) : p.values.map((v, i) => (i === k ? index : v));
        return { ...p, values: values.length > 0 ? values : p.values };
      }),
    addRing: () => setPicks((p) => ({ ...p, values: [...p.values, p.values[p.values.length - 1] ?? 0] })),
    setHole: (hole) => setPicks((p) => ({ ...p, hole })),
    title,
    setTitle,
    fmt,
    setFmt,
    notice: built ? droppedPieRows(built.dropped, built.total) : null,
    problem: built && !built.spec ? NO_ROWS : null,
    preview,
    options,
    wedges,
    labels: built?.spec?.labels ?? [],
    keys: pieKeys(built?.spec?.labels ?? []),
    colors: (built?.spec?.labels ?? []).map((_, i) => (colors ? colors[i % colors.length] : DEFAULT_CYCLE[i % DEFAULT_CYCLE.length])),
    exportNow,
  };
}
