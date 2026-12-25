// An Origin box / violin / strip page's tick text and sub-group colours, read LIVE off the columns the stage draws (F-387, F-388).
//
// Origin stores the RULE (which row of a column's labels names the box, the prefix, whether the plots group by the Comments row)
// and reads the text from the columns it draws. This is the same: the figure carries `Dist2Extra.labelRow` / `labelPrefix` /
// `groupRow`, and the text comes from the dataset on show (`columnMetaList`: the comments; the column's own label: the long name),
// so a reordered, removed, renamed or swapped column keeps its own name and another sheet in the window reads its own columns.
//
//  - Every DRAWN column must have text in the row, else the column names stand for all (never a mixture).
//  - The text is per AXIS slot. A column that is all empty keeps its slot while "empty levels" is on and shows its own text if it
//    has any; it never shifts a neighbour's name, because each slot's channel is read off the slot's key (`ch:<channel>`).
//  - Equal neighbours are Origin's merged cell (`tickMerge`) only when at least two neighbours ARE equal; distinct names are plain
//    tick labels (the wrap-or-rotate fit applies).
//  - The colour of a box is its column's place in its run of equal comments among the PLOTTED columns (`colorLevels`; an empty
//    column keeps its place, as in Origin); a colour-by pick (a `colorLevels` already on the draw) wins.
//  - Only a per-channel plot reads it: a "group by" pick wins and the draw is returned as it was. Facet panels keep column names.

import { columnMetaList } from "../../lib/columnmeta";
import { undedupedLabel } from "../../lib/originCurveText";
import { labelRows } from "../../lib/labelRows";
import type { Dist2Extra, StatLabelRow } from "../../lib/statDist2Extra";
import type { DataStruct } from "../../lib/types";
import { groupPositions, withPositions } from "../../lib/statGroupPositions";
import { boundLegend, withPageMarks } from "./statPageMarks";
import type { StatDrawData } from "./statRender";
import type { LevelAxes } from "./statStageLevels";

/** The channel of a per-channel slot key (-1: the sheet's X column, `statXColumnBox`); NaN for any other slot (a group level). */
const channelOf = (key: string | undefined): number => (key?.startsWith("ch:") ? Number(key.slice(3)) : NaN);

type Row = StatLabelRow;
type Live = Pick<Dist2Extra, "labelRow" | "labelPrefix" | "tickNames" | "groupRow" | "legendLabels" | "legendBind" | "stars" | "starsHidden" | "groupPitch" | "headerBand">;

/** One column's text in `row` ("" when it has none). A long name counts only where it differs from the short name. */
function textOf(data: DataStruct, metas: ReturnType<typeof columnMetaList>, row: Row, ch: number): string {
  if (ch === -1) return xText(data, row); // the sheet's X column drawn as a box
  if (row === "units") return data.units[ch] ?? "";
  if (row.startsWith("row:")) return labelRows(data).find((r) => r.index === Number(row.slice(4)))?.cells[ch] ?? ""; // a label row of the file
  const meta = metas[ch];
  if (!meta) return "";
  if (row === "comments") return meta.comment ?? "";
  // Origin prints the column's own long name: two columns both named "After" read "After" twice, never "After (2)" (F-1450)
  const label = undedupedLabel(data.labels, ch, data.metadata?.origin_column_labels as unknown[] | undefined);
  return label !== meta.shortName ? label : "";
}

/** The sheet's X column's text in `row` (its comment, or its long name where that differs from its short name). */
function xText(data: DataStruct, row: Row): string {
  if (row.startsWith("row:")) return labelRows(data).find((r) => r.index === Number(row.slice(4)))?.x ?? "";
  if (row === "units") return "";
  const meta = (data.metadata ?? {}) as Record<string, unknown>;
  const name = String(meta.x_column_name ?? "");
  if (row === "comments") return String((meta.column_comments as Record<string, unknown> | undefined)?.[name] ?? "");
  const long = String(meta.x_column_long ?? "");
  return long !== name ? long : "";
}

/** Place of each entry inside its run of equal texts (0, 1, 2, 0, 1, 2 ...). */
function runPositions(texts: readonly string[]): number[] {
  let start = 0;
  return texts.map((t, i) => {
    if (i > 0 && t !== texts[i - 1]) start = i;
    return i - start;
  });
}

export function withLiveText(
  draw: StatDrawData | null, data: DataStruct | null | undefined, axes: LevelAxes | null, live: Live | undefined, dsId?: string,
): StatDrawData | null {
  if (!draw || !data || !axes || !live || !(live.labelRow || live.tickNames || live.groupRow || live.headerBand || live.stars || live.legendBind)) return draw;
  if (draw.mode !== "box" && draw.mode !== "strip" && draw.mode !== "violin") return draw;
  const n = draw.mode === "box" ? draw.boxes.length : draw.mode === "strip" ? draw.points.length : draw.violins.length;
  const filled = axes.flat.slots.filter((s) => s.n > 0);
  const drawn = filled.map((s) => channelOf(s.key));
  // per-channel plots only (slot keys `ch:<channel>`), and exactly the groups the draw has
  if (n < 1 || drawn.length !== n || drawn.some(Number.isNaN) || axes.flat.slots.some((s) => Number.isNaN(channelOf(s.key)))) return withPageMarks(draw, live, dsId, { legend: null, legendNote: live.legendBind ? "The page's colour legend is not drawn: the graph is not one box per column" : null }, [], []);
  const metas = columnMetaList(data);
  const out: Record<string, unknown> = {};
  if (live.labelRow) {
    const row = live.labelRow;
    const texts = drawn.map((c) => textOf(data, metas, row, c));
    const slotChans = draw.slots ? draw.slots.map((s) => channelOf(s.key)) : drawn;
    if (texts.every((t) => t !== "") && slotChans.every((c) => !Number.isNaN(c))) {
      const prefix = live.labelPrefix ?? "";
      const tickText = slotChans.map((c) => {
        const t = textOf(data, metas, row, c);
        return t === "" ? "" : prefix + t;
      });
      out.tickText = tickText;
      out.tickMerge = tickText.some((t, i) => i > 0 && t !== "" && t === tickText[i - 1]);
    }
  }
  if (live.headerBand) { // the top labels show the Comments row: one text per axis slot, none empty (F-1480); drawn by `statHeaderBand`
    const chans = draw.slots ? draw.slots.map((s) => channelOf(s.key)) : drawn;
    const texts = chans.map((c) => (Number.isNaN(c) ? "" : textOf(data, metas, "comments", c)));
    if (texts.length && texts.every((t) => t !== "")) out.bandTexts = texts;
  }
  if (live.tickNames) { // names from a dataset the plot does not draw: tick k is name k, whichever column stands there (F-1321)
    const names = live.tickNames;
    const slots = draw.slots ?? filled;
    const text = slots.map((s) => names[axes.flat.slots.findIndex((a) => a.key === s.key)] ?? "");
    if (text.every((t) => t !== "")) { out.tickText = text; out.tickMerge = text.some((t, i) => i > 0 && t === text[i - 1]); }
  }
  const pick = "colorLevels" in draw && !!draw.colorLevels; // a colour-by pick wins over the page's colours
  // an entry names COLUMNS: with the page's binding every box takes its own column's entry, wherever the column stands
  const bound = boundLegend(live, dsId, axes.flat.slots, data.metadata);
  if (bound.levels && !pick) out.colorLevels = bound.levels;
  else if (live.groupRow === "comments" && !pick) {
    // an empty column is still a plot of Origin's group: it keeps its place, so its neighbours keep their colours
    const placed = axes.flat.slots
      .map((s) => ({ filled: s.n > 0, text: textOf(data, metas, "comments", channelOf(s.key)) }))
      .filter((s) => s.filled || s.text !== "");
    if (placed.every((s) => s.text !== "")) {
      const all = runPositions(placed.map((s) => s.text));
      out.colorLevels = all.filter((_, i) => placed[i].filled);
    }
  }
  // an Origin page with proven box positions: the boxes of a run of equal comments stand `groupPitch` apart about the run's middle
  const slots0 = draw.slots ?? filled.map((s, i) => ({ ...s, group: i }));
  const comments = slots0.map((s) => textOf(data, metas, "comments", channelOf(s.key)));
  const xs = live.groupRow === "comments" && live.groupPitch ? groupPositions(comments, live.groupPitch) : null;
  const runs = live.groupRow === "comments" && comments.every((c) => c !== "") ? comments : null; // the sub-groups, for the gap between groups (`lib/boxSpacing`)
  const stamped = runs ? slots0.map((s, i) => ({ ...s, run: runs[i] })) : slots0;
  if (xs) out.slots = withPositions(stamped, xs);
  else if (runs) out.slots = stamped;
  const shown = Object.keys(out).length ? ({ ...draw, ...out } as StatDrawData) : draw;
  // the page's legend and stars: the boxes sit on the drawn axis (`draw.slots`, hidden empty levels already out)
  const onAxis = (shown as { slots?: typeof slots0 | null }).slots ?? filled;
  const legend = {
    legend: bound.levels && !pick ? bound.legend : null,
    legendNote: bound.note ?? (bound.levels && pick ? "The page's colour legend is not drawn: a colour-by pick colours the boxes" : null),
  };
  return withPageMarks(shown, live, dsId, legend, onAxis, onAxis.map((s) => s.n === 0), data.metadata);
}
