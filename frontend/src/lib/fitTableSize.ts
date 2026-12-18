// The size of an app-added results table, as shares of the plot frame. The table layer draws its cells in a fixed 9 px
// font and stretches its rows to fill the box, so a share chosen by row count alone was a box of tall rows and small
// text on a big plot (a drop onto a docked tile gave ~260 x 225 px for six rows). Given the plot's size in px the box is
// sized to its text instead: a row about as tall as the text, a column about as wide as its longest cell. Pure.

const ROW_PX = 18;
const CHAR_PX = 5.8;
const PAD_PX = 12;
const MIN_W_PX = 90;

/** Share of the plot frame a table takes when the frame's size is not known: its width, and a height that grows with its rows. */
export const tableSizeByRows = (rows: number): [number, number] => [0.32, Math.min(0.45, Math.max(0.22, 0.055 * rows))];

/** `[width, height]` as shares of a plot frame of `area` px (the box fits its text); by row count when the frame is not known. */
export function tableSizeFor(rows: readonly (readonly string[])[], area?: { w: number; h: number } | null): [number, number] {
  if (!area || area.w <= 0 || area.h <= 0 || rows.length === 0) return tableSizeByRows(rows.length);
  const cols = Math.max(1, ...rows.map((r) => r.length));
  let width = 0;
  for (let j = 0; j < cols; j++) width += Math.max(...rows.map((r) => (r[j] ?? "").length)) * CHAR_PX + PAD_PX;
  const w = Math.min(0.6, Math.max(MIN_W_PX, width) / area.w);
  const h = Math.min(0.6, (rows.length * ROW_PX) / area.h);
  return [w, h];
}
