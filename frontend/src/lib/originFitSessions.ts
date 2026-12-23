// `metadata.origin_fit_sessions` (io/origin_project/opju_fit_sessions.py): the fits an
// Origin project saved on this worksheet, each with Origin's function name, its
// parameters in Origin's order, and (when the library has that function with the same
// parameters) the registry model and start values in the registry's order.

import type { DataStruct } from "./types";

export interface OriginFitSession {
  function: string;
  model: string | null;
  refusal: string | null;
  params: { name: string; value: number }[];
  /** Registry order; present only when `model` is. */
  p0?: number[];
  fixed?: boolean[];
  lower?: (number | null)[];
  upper?: (number | null)[];
  /** Origin short names of the fitted columns. */
  xColumn?: string;
  yColumn?: string;
  /** Absent: there is nothing to open here (`unresolved` says why). */
  yChannel?: number;
  /** null = the worksheet's own X. */
  xChannel?: number | null;
  /** 0-based inclusive rows; absent = the whole column. */
  rows?: [number, number];
  /** X at both ends of `rows` as imported, to notice a worksheet edit. */
  xEnds?: (number | null)[];
  /** Rows Origin left out because a fitted cell is masked. */
  maskedRows?: number[];
  /** Origin's instrumental weighting column. */
  weightChannel?: number;
  /** The data no longer gives Origin's saved statistics. */
  note?: string;
  /** Why the source worksheet is not proven; the user chooses. */
  unresolved?: string;
}

export function readFitSessions(meta: Record<string, unknown>): OriginFitSession[] {
  const raw = meta.origin_fit_sessions;
  if (!Array.isArray(raw)) return [];
  return raw.filter((r): r is OriginFitSession => {
    if (!r || typeof r !== "object") return false;
    const s = r as Record<string, unknown>;
    return (
      typeof s.function === "string" &&
      Array.isArray(s.params) &&
      (s.yChannel === undefined || typeof s.yChannel === "number") &&
      (s.model === null || typeof s.model === "string")
    );
  });
}

/** Why the worksheet no longer matches what the fit was resolved against (null: it does). */
export function fitSourceChanged(s: OriginFitSession, data: DataStruct): string | null {
  const names = data.metadata?.origin_column_names;
  const moved = (channel: number | null | undefined, name: string | undefined): boolean =>
    Array.isArray(names) && typeof channel === "number" && name !== undefined && names[channel] !== name;
  const x = (row: number): number | undefined => (s.xChannel == null ? data.time[row] : data.values[row]?.[s.xChannel]);
  const shifted = s.rows?.some((row, i) => s.xEnds?.[i] != null && x(row) !== s.xEnds[i]);
  return moved(s.yChannel, s.yColumn) || moved(s.xChannel, s.xColumn) || shifted
    ? "The worksheet's columns or rows changed since import."
    : null;
}
