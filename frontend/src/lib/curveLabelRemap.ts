// A curve's label column follows a column removal, insert or move (wave 53, `SeriesStyle.labels.key`): the record keeps its column, and a
// record whose column was removed goes (the curve then falls back to the plot-wide setting, which follows the same rule). A text column is
// picked by name and has no index; a record that writes the Y value, X or the row number has none to follow.

import type { SeriesStyle } from "./seriesStyleTypes";

export function remapStyleLabels(styles: Record<number, SeriesStyle>, remap: (channel: number) => number | null): Record<number, SeriesStyle> {
  let out = styles;
  for (const [ch, st] of Object.entries(styles)) {
    const labels = st?.labels;
    if (!labels || labels.text !== undefined || labels.key === undefined) continue;
    const key = remap(labels.key);
    if (key === labels.key) continue;
    if (out === styles) out = { ...styles };
    const { labels: _gone, ...rest } = st;
    void _gone;
    out[Number(ch)] = key === null ? rest : { ...rest, labels: { ...labels, key } };
  }
  return out;
}
