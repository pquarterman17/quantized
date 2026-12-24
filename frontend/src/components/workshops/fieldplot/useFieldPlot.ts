// Vector field workshop — state hook. Owns the X/Y/U/V picks, the quiver/
// streamline mode, title and export format; derives ONE gridded request from
// the active dataset's ANALYSIS view (excluded and filtered rows already
// gone), previews it through the route as a PNG and exports that same
// request. The view stays thin.

import { useEffect, useMemo, useState } from "react";

import { exportFieldFigure } from "../../../lib/api/figures";
import { stemFromName } from "../../../lib/exportActive";
import { measuredAnalysisData } from "../../../lib/measuredCut";
import { rowsLeftOutNote } from "../../../lib/rowsLeftOutLine";
import { useActiveDataset } from "../../../store/useApp";
import { useFollowColumnPicks } from "../useFollowColumnPicks";
import { columnOptions, defaultPicks, picksByName, type AuxColumn } from "../ternary/auxColumns";
import { exportAuxFigure } from "../ternary/auxFigureExport";
import { useWindowedActive, useWindowNote } from "../ternary/auxRowWindow";
import { useFigurePreview, type FigurePreview } from "../ternary/auxFigurePreview";
import type { AuxFigureFormat } from "../ternary/AuxFigureFrame";
import { buildFieldRequest, droppedFieldRowsNotice, type FieldPicks } from "./fieldRequest";
import { AUX_EXPORT_FORMATS, exportFormatFor } from "../../../lib/exportPrefs";

export type FieldKind = "quiver" | "streamline";

export interface FieldPlotState {
  hasData: boolean;
  columns: AuxColumn[];
  picks: FieldPicks;
  setPick: (key: keyof FieldPicks, index: number) => void;
  kind: FieldKind;
  setKind: (kind: FieldKind) => void;
  title: string;
  setTitle: (title: string) => void;
  fmt: AuxFigureFormat;
  setFmt: (fmt: AuxFigureFormat) => void;
  notice: string | null;
  problem: string | null;
  preview: FigurePreview;
  exportNow: () => Promise<void>;
}

export function useFieldPlot(): FieldPlotState {
  const active = useActiveDataset();
  const { sheet, windowProblem } = useWindowedActive(active); // the plot's row window: the field is drawn from the window's rows
  const windowNoteText = useWindowNote();
  const data = useMemo(() => measuredAnalysisData(sheet), [sheet]);
  const activeId = active?.id ?? null;
  const activeName = active?.name ?? "";

  const columns = useMemo(() => (data ? columnOptions(data) : []), [data]);
  const [picks, setPicks] = useState<FieldPicks>({ x: 0, y: 1, u: 2, v: 3 });
  const [kind, setKind] = useState<FieldKind>("quiver");
  const [title, setTitle] = useState("");
  const [fmt, setFmt] = useState<AuxFigureFormat>(() => exportFormatFor(AUX_EXPORT_FORMATS) as AuxFigureFormat);

  // Column indices from the PREVIOUS dataset would silently plot the wrong
  // columns, so re-derive the picks whenever the active dataset changes.
  useEffect(() => {
    if (!data) return;
    const [x, y, u, v] = picksByName(data, ["x", "y", "u", "v"]) ?? defaultPicks(data, 4);
    setPicks({ x, y, u, v });
    setTitle(activeName);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `data` omitted: a row-state edit must not reset the picks
  }, [activeId, activeName]);
  // A column added/removed under a pick follows it by label; a lost one takes the default for its place.
  useFollowColumnPicks(active, (follow) => setPicks((p) => {
    const at = (col: number, place: number) => follow(col) ?? (data ? defaultPicks(data, 4)[place]! : -1);
    return { x: at(p.x, 0), y: at(p.y, 1), u: at(p.u, 2), v: at(p.v, 3) };
  }));

  const stem = stemFromName(activeName);
  const built = useMemo(
    () => (data ? buildFieldRequest(data, picks, { kind, title, filename: `${stem}-field` }) : null),
    [data, picks, kind, title, stem],
  );
  const preview = useFigurePreview("/api/export/field-figure", built?.spec ?? null);

  const exportNow = () =>
    exportAuxFigure({
      rowWindow: true,
      build: (view, s) => buildFieldRequest(view, picks, { kind, title, filename: `${s}-field` }).spec,
      send: (spec, signal) => exportFieldFigure({ ...spec, fmt }, signal),
      empty: built?.error ?? "No field can be drawn.",
    });

  return {
    hasData: !!data,
    columns,
    picks,
    setPick: (key, index) => setPicks((p) => ({ ...p, [key]: index })),
    kind,
    setKind,
    title,
    setTitle,
    fmt,
    setFmt,
    notice: [windowNoteText, rowsLeftOutNote(sheet), built ? droppedFieldRowsNotice(built.dropped, built.total) : null].filter(Boolean).join(" ") || null,
    problem: windowProblem ?? built?.error ?? null,
    preview,
    exportNow,
  };
}
