// Where a dragged legend box lands (pure). In the plot frame: snapped to one of the corner positions the
// legend-position setting offers when it is dropped close to one, else a free place as fractions of the frame
// (`PlotView.legendFrameXY`, which the export anchors the same way). Pushed out past the frame, it stands in the
// margin instead (`pastFrame`; store/legendMove keeps that as fractions of the stage).

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type LegendCorner = "nw" | "ne" | "sw" | "se";
export type LegendPlace = { corner: LegendCorner } | { xy: [number, number] };

/** A corner position's gap from the frame (the `.qzk-legend.nw` ... rules in styles/shell.css). */
export const CORNER_INSET = 8;
export const SNAP_PX = 14;

/** `box` is where the pointer would put the legend, in the same pixels as `frame`. */
export function placeLegend(box: Box, frame: Box): LegendPlace & { left: number; top: number } {
  const roomX = Math.max(0, frame.width - box.width);
  const roomY = Math.max(0, frame.height - box.height);
  const clamp = (v: number, room: number) => Math.min(room, Math.max(0, v));
  /** One coordinate inside the frame, and which side's inset it snapped to (0 = near the start, 1 = near the end). */
  const snap = (v: number, room: number): [number, 0 | 1 | null] => {
    const at = clamp(v, room);
    const lo = clamp(CORNER_INSET, room);
    const hi = clamp(room - CORNER_INSET, room);
    if (Math.abs(at - lo) <= SNAP_PX) return [lo, 0];
    if (Math.abs(at - hi) <= SNAP_PX) return [hi, 1];
    return [at, null];
  };
  const [x, sx] = snap(box.left - frame.left, roomX);
  const [y, sy] = snap(box.top - frame.top, roomY);
  const at = { left: frame.left + x, top: frame.top + y };
  if (sx !== null && sy !== null) return { ...at, corner: `${sy ? "s" : "n"}${sx ? "e" : "w"}` as LegendCorner };
  return { ...at, xy: [frame.width ? x / frame.width : 0, frame.height ? y / frame.height : 0] };
}

/** Does `box` reach more than `slack` px outside `frame`? That is a move into the margin, not one towards a corner. */
export function pastFrame(box: Box, frame: Box, slack: number): boolean {
  const over = (a: number, size: number, start: number, room: number) => Math.max(start - a, a + size - (start + room));
  return over(box.left, box.width, frame.left, frame.width) > slack || over(box.top, box.height, frame.top, frame.height) > slack;
}
