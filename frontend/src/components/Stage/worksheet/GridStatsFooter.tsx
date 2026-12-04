// Sticky per-column statistics footer for the worksheet grid (WORKSHEET_PLAN
// item 2), opt-in via the Stats toggle. Stats are fetched by the worksheet
// view hook over `analysisRows` (filter + mask pruned, independent of the
// windowed/visible range) — this component only renders the fetched values,
// stacked as one sticky block pinned to the bottom of the grid's scroll
// region. "ignore"-role columns blank their stats (out of analysis), matching
// the old WorksheetTable behaviour. Text columns (item 8) always blank ("—")
// — read-only, never in stats — positioned by file order like GridHeader/
// GridRow (worksheet audit follow-up, `textLayout`).

import { Fragment } from "react";

import { type ColumnTime } from "../../../lib/columnTime";
import { formatTimeStat } from "../../../lib/columnTimeStats";
import type { ColumnTally } from "../../../lib/cellText";
import type { TextColumn } from "../../../lib/originTextColumns";
import type { CalcResult, ChannelRole } from "../../../lib/types";
import { fmtDispStat } from "../../../lib/locale";
import { useFormatEpoch } from "../../../lib/useFormatEpoch";
import type { TextColumnLayout } from "./textColumns";

// The descriptive-stats keys surfaced in the footer (StatsCard's set, plus
// Origin's sum / SE of mean / variance / range / missing — worksheet audit
// #19; `sum` and `missing` come from useWorksheetStats, the rest from the
// route).
// Each row is [short label, stat key, full name]. The short label has to fit
// the 44 px row-number gutter (it was cut to "Me…", "Va…", "SE me…"); the
// full name is the row header's tooltip and accessible name.
export const STAT_ROWS: [string, string, string][] = [
  ["Mean", "mean", "Mean"],
  ["Std", "std", "Standard deviation"],
  ["SEM", "sem", "Standard error of the mean"],
  ["Var", "var", "Variance"],
  ["Min", "min", "Minimum"],
  ["Max", "max", "Maximum"],
  ["Range", "range", "Range (max - min)"],
  ["Median", "median", "Median"],
  ["Sum", "sum", "Sum"],
  ["N", "N", "N"],
  ["Missing", "missing", "Missing (blank or non-numeric cells)"],
];

const TEXT_ROW: [string, string, string] = ["Text", "textCells", "Text cells left out of the statistics"];
const CODE_ROW: [string, string, string] = ["Code", "codeCells", "Cells missing by the column's missing-value code"];

export interface GridStatsFooterProps {
  channelRoles: Record<number, ChannelRole>;
  colStats: (CalcResult | null)[] | null;
  statsErr: boolean;
  visibleCols: number[];
  leadingSpacer: number;
  trailingSpacer: number;
  colWidth: number;
  /** Per-column width (MAIN_PLAN #3); -1 = the pinned x column. Text columns
   *  keep the uniform `colWidth`. */
  widthOf: (col: number) => number;
  gutterWidth: number;
  rowHeight: number;
  textLayout: TextColumnLayout;
  /** Pinned (frozen) columns + sticky `left`s, as GridRow. */
  frozenCols?: number[];
  frozenLeft?: (col: number) => number;
  /** Which columns hold dates, times, months or weekdays: their statistics read as such (lib/columnTimeStats.ts). */
  kindOf?: (col: number) => ColumnTime | null;
  /** Text cells and missing-code cells per column (lib/cellText.ts `columnTally`): the rows appear when some column has any. */
  tally?: ColumnTally;
}

export default function GridStatsFooter({
  channelRoles,
  colStats,
  statsErr,
  visibleCols,
  leadingSpacer,
  trailingSpacer,
  colWidth,
  widthOf,
  gutterWidth,
  rowHeight,
  textLayout,
  frozenCols = [],
  frozenLeft = () => 0,
  kindOf,
  tally,
}: GridStatsFooterProps) {
  useFormatEpoch(); // re-render when the Numbers prefs change
  if (statsErr) {
    return (
      <div className="qzk-grid-footer" style={{ position: "sticky", bottom: 0, zIndex: 3 }}>
        <div role="row" className="qzk-grid-row" style={{ height: rowHeight }}>
          <div
            role="rowheader"
            className="qzk-grid-cell qzk-grid-headcell qzk-grid-rownum"
            style={{ position: "sticky", left: 0, width: gutterWidth, flexShrink: 0 }}
          />
          <div role="gridcell" className="qzk-grid-cell qzk-ds-meta" style={{ flex: 1, textAlign: "left" }}>
            statistics unavailable offline
          </div>
        </div>
      </div>
    );
  }

  /** The statistic `key` of column `c` (-1 = X), in the column's own reading. */
  const rows = [...STAT_ROWS, ...(tally?.text ? [TEXT_ROW] : []), ...(tally?.code ? [CODE_ROW] : [])];
  const stat = (key: string, c: number): string => {
    if (key === "textCells" || key === "codeCells") return String((key === "textCells" ? tally?.textBy : tally?.codeBy)?.[c] ?? 0);
    const ct = kindOf?.(c);
    return ct ? formatTimeStat(key, colStats?.[c + 1]?.[key], ct, fmtDispStat) : fmtDispStat(key, colStats?.[c + 1]?.[key]);
  };
  const textCell = (t: TextColumn) => (
    <div key={`text-${t.shortName}`} role="gridcell" className="qzk-grid-cell" style={{ width: colWidth, flexShrink: 0 }}>
      —
    </div>
  );

  return (
    <div className="qzk-grid-footer" style={{ position: "sticky", bottom: 0, zIndex: 3 }}>
      {rows.map(([label, key, full]) => (
        <div role="row" key={key} className="qzk-grid-row" style={{ height: rowHeight }}>
          <div
            role="rowheader"
            className="qzk-grid-cell qzk-grid-headcell qzk-grid-rownum"
            title={`${full} (column statistic)`}
            aria-label={full}
            style={{ position: "sticky", left: 0, zIndex: 3, width: gutterWidth, flexShrink: 0 }}
          >
            {label}
          </div>
          <div
            role="gridcell"
            className="qzk-grid-cell"
            style={{ position: "sticky", left: gutterWidth, zIndex: 3, background: "var(--surface-2)", width: widthOf(-1), flexShrink: 0 }}
          >
            {colStats ? stat(key, -1) : "…"}
          </div>
          {textLayout.before.map(textCell)}
          {frozenCols.map((c) => (
            <div
              key={c}
              role="gridcell"
              className="qzk-grid-cell"
              style={{ position: "sticky", left: frozenLeft(c), zIndex: 3, background: "var(--surface-2)", width: widthOf(c), flexShrink: 0 }}
            >
              {channelRoles[c] === "ignore" ? "—" : colStats ? stat(key, c) : "…"}
            </div>
          ))}
          {frozenCols.length > 0 && textLayout.after(frozenCols[frozenCols.length - 1]).map(textCell)}
          {leadingSpacer > 0 && <div style={{ width: leadingSpacer, flexShrink: 0 }} aria-hidden="true" />}
          {visibleCols.map((c) => (
            <Fragment key={c}>
              <div role="gridcell" className="qzk-grid-cell" style={{ width: widthOf(c), flexShrink: 0 }}>
                {channelRoles[c] === "ignore" ? "—" : colStats ? stat(key, c) : "…"}
              </div>
              {textLayout.after(c).map(textCell)}
            </Fragment>
          ))}
          {trailingSpacer > 0 && <div style={{ width: trailingSpacer, flexShrink: 0 }} aria-hidden="true" />}
          {textLayout.trailing.map(textCell)}
        </div>
      ))}
    </div>
  );
}
