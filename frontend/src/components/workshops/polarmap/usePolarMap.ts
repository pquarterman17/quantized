// Polar map state hook: picks, title, format; ONE request over the active
// dataset's ANALYSIS view, previewed through /api/export/figure as a PNG and
// exported as the same request (the pie workshop's shape).

import { useMemo, useState } from "react";

import { postDownload } from "../../../lib/api/http";
import { stemFromName } from "../../../lib/exportActive";
import { measuredAnalysisData } from "../../../lib/measuredCut";
import { rowsLeftOutNote } from "../../../lib/rowsLeftOutLine";
import { useActiveDataset } from "../../../store/useApp";
import { columnOptions } from "../ternary/auxColumns";
import { exportAuxFigure } from "../ternary/auxFigureExport";
import { useWindowedActive } from "../ternary/auxRowWindow";
import { useFigurePreview } from "../ternary/auxFigurePreview";
import type { AuxFigureFormat } from "../ternary/AuxFigureFrame";
import { emptyMatrixConfig, matrixToPolarData, type PolarMatrixConfig } from "./polarMatrix";
import { buildPolarMapRequest, guessPolarPicks, type PolarMapPicks } from "./polarMapRequest";
import { AUX_EXPORT_FORMATS, exportFormatFor } from "../../../lib/exportPrefs";

// Matrix mode with a refused matrix has no data yet; the controls still show.
const NO_DATA_PICKS: PolarMapPicks = { chi: 0, phi: -1, z: 1, projection: "equal_area", mode: "heatmap", cmap: "viridis", logZ: false };

const NO_OVERRIDES: Partial<PolarMapPicks> = {};
const MATRIX_PICKS = { chi: 0, phi: -1, z: 1 } as const;

export function usePolarMap() {
  const active = useActiveDataset();
  const { sheet, windowProblem } = useWindowedActive(active); // the plot's row window: the map is drawn from the window's rows
  const source = useMemo(() => measuredAnalysisData(sheet), [sheet]);
  // "matrix": the worksheet is a grid (rows = one angle, columns = the other)
  // unrolled to the long form below; everything after this is the same path.
  const [input, setInput] = useState<"columns" | "matrix">("columns");
  const [matrix, setMatrix] = useState<PolarMatrixConfig>(emptyMatrixConfig);
  const unrolled = useMemo(() => (input === "matrix" && source ? matrixToPolarData(source, matrix) : null), [input, source, matrix]);
  const data = unrolled ? (unrolled.data ?? null) : source;
  const matrixProblem = unrolled?.problem ?? null;
  const columns = useMemo(() => (data ? columnOptions(data) : []), [data]);
  const activeId = active?.id ?? "";
  const activeName = active?.name ?? "";
  // Picks re-guess on a dataset switch only (a row-state edit keeps them).
  const [overrides, setOverrides] = useState<{ id: string; picks: Partial<PolarMapPicks> }>({ id: "", picks: {} });
  const [title, setTitle] = useState("");
  const [fmt, setFmt] = useState<AuxFigureFormat>(() => exportFormatFor(AUX_EXPORT_FORMATS) as AuxFigureFormat);
  const own = overrides.id === activeId ? overrides.picks : NO_OVERRIDES;
  const guess = useMemo(
    () => (data ? guessPolarPicks(data) : source ? NO_DATA_PICKS : null),
    [data, source],
  );
  // The unrolled matrix is Phi (X), Chi, Intensity by construction.
  const picks = useMemo(() => (guess ? { ...guess, ...own, ...(input === "matrix" ? MATRIX_PICKS : null) } : null), [guess, own, input]);
  const setPick = (patch: Partial<PolarMapPicks>) =>
    setOverrides({ id: activeId, picks: { ...own, ...patch } });

  const stem = stemFromName(activeName);
  const built = useMemo(
    () => (data && picks ? buildPolarMapRequest(data, picks, { title, filename: `${stem}-polarmap` }) : null),
    [data, picks, title, stem],
  );
  const preview = useFigurePreview("/api/export/figure", built?.spec ?? null);

  const exportNow = () =>
    exportAuxFigure({
      rowWindow: true,
      build: (view, s) => {
        const d = input === "matrix" ? matrixToPolarData(view, matrix).data : view;
        return picks && d ? buildPolarMapRequest(d, picks, { title, filename: `${s}-polarmap` }).spec : null;
      },
      send: (spec, signal) => postDownload("/api/export/figure", { ...spec, fmt }, `${spec.filename}.${fmt}`, signal),
      empty: "Nothing to draw: check the tilt, azimuth and intensity columns.",
    });

  return {
    hasData: !!source,
    input,
    setInput,
    matrix,
    setMatrix,
    matrixProblem,
    columns,
    picks,
    setPick,
    title,
    setTitle,
    fmt,
    setFmt,
    notice: [rowsLeftOutNote(sheet), built && built.dropped > 0 ? `${built.dropped} row${built.dropped === 1 ? "" : "s"} without all three values left out.` : null].filter(Boolean).join(" ") || null,
    problem: windowProblem ?? matrixProblem ?? built?.problem ?? null,
    preview,
    exportNow,
  };
}
