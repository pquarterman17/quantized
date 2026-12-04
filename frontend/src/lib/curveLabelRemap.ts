// A curve's label column follows a column removal, insert or move (wave 53, `SeriesStyle.labels.key`): the record keeps its column, and a
// record whose column was removed goes (the curve then falls back to the plot-wide setting, which follows the same rule). A text column is
// picked by name (no index: a legacy `key` of -1 maps to itself) and a record that writes the Y value, X or the row has no column to follow.
// Edits `styles` in place: the caller passes the fresh copy its own channel remap just made.

import type { SeriesStyle } from "./seriesStyleTypes";

export function remapStyleLabels(styles: Record<number, SeriesStyle>, remap: (channel: number) => number | null): Record<number, SeriesStyle> {
  for (const [ch, { labels, ...rest }] of Object.entries(styles)) {
    const key = labels?.key === undefined ? undefined : remap(labels.key);
    if (key !== labels?.key && labels) styles[Number(ch)] = key === null ? rest : { ...rest, labels: { ...labels, key } };
  }
  return styles;
}
