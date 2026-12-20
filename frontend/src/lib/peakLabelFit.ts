// Which way a whole set of peak labels is written, and which of them have room. The dot of every label is at its peak
// (the caller puts it there: X the fitted centre, Y the drawn curve's own tip); only the TEXT may vary, and the whole set
// takes ONE orientation: all horizontal (the note's usual place, right of the dot) when every label is clear that way, else all
// vertical (`look.rot` 90, up from the tip, for a peak; 270, down from it, for a dip). A text box may cross neither the drawn
// curves, another label, the legend nor the plot frame; a label with no such box is left out and counted. Pure: boxes are in
// canvas px and come measured (lib/peakLabelLive.ts).

export interface Rect { x0: number; y0: number; x1: number; y1: number }
export type Orientation = "horizontal" | "vertical";

/** The boxes one label's text would fill, each way. */
export interface LabelBoxes { horizontal: Rect; vertical: Rect }

/** Drawn-curve samples (canvas px) bucketed on a grid: `hits(box, pad)` says whether any lies in the box grown by `pad`. */
export class InkIndex {
  private readonly cells = new Map<number, number[]>();
  constructor(xs: ArrayLike<number>, ys: ArrayLike<number>, private readonly cell = 4) {
    for (let i = 0; i < xs.length; i++) {
      const key = this.key(Math.floor(xs[i]! / cell), Math.floor(ys[i]! / cell));
      const at = this.cells.get(key);
      if (at) at.push(xs[i]!, ys[i]!); else this.cells.set(key, [xs[i]!, ys[i]!]);
    }
  }

  private key(cx: number, cy: number): number {
    return cx * 100_003 + cy;
  }

  hits(r: Rect, pad: number): boolean {
    const c = this.cell;
    for (let cx = Math.floor((r.x0 - pad) / c); cx <= Math.floor((r.x1 + pad) / c); cx++) {
      for (let cy = Math.floor((r.y0 - pad) / c); cy <= Math.floor((r.y1 + pad) / c); cy++) {
        const at = this.cells.get(this.key(cx, cy));
        if (!at) continue;
        for (let k = 0; k < at.length; k += 2) {
          if (at[k]! >= r.x0 - pad && at[k]! <= r.x1 + pad && at[k + 1]! >= r.y0 - pad && at[k + 1]! <= r.y1 + pad) return true;
        }
      }
    }
    return false;
  }
}

const meets = (a: Rect, b: Rect): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const inside = (r: Rect, f: Rect): boolean => r.x0 >= f.x0 && r.x1 <= f.x1 && r.y0 >= f.y0 && r.y1 <= f.y1;

export interface Blockers {
  ink: InkIndex;
  /** The legend box, canvas px, when one stands over the plot. */
  legend?: Rect | null;
  frame: Rect;
  /** Clearance kept from the curve and from other boxes, px. */
  pad?: number;
}

/** Which of `boxes` (in the order they are decided: left to right) have room: inside the frame, off the curves, the legend and each other. */
export function roomFor(boxes: readonly Rect[], b: Blockers): boolean[] {
  const pad = b.pad ?? 1.5;
  const taken: Rect[] = [];
  return boxes.map((r) => {
    const ok = inside(r, b.frame) && !b.ink.hits(r, pad)
      && !(b.legend && meets(r, b.legend)) && !taken.some((t) => meets(grow(r, pad), t));
    if (ok) taken.push(r);
    return ok;
  });
}

const grow = (r: Rect, p: number): Rect => ({ x0: r.x0 - p, y0: r.y0 - p, x1: r.x1 + p, y1: r.y1 + p });

export interface Choice {
  orientation: Orientation;
  /** Per label, in the input order: does it have room in `orientation`. */
  keep: boolean[];
  leftOut: number;
}

/** All horizontal if every label is clear so; else all vertical; if neither takes all, the one that leaves fewer out
 *  (vertical on a tie: it is the convention for a crowded plot). `order`: the label indices in the order to decide them. */
export function chooseOrientation(labels: readonly LabelBoxes[], order: readonly number[], b: Blockers): Choice {
  const run = (how: Orientation): boolean[] => {
    const ok = roomFor(order.map((i) => labels[i]![how]), b);
    const keep = new Array<boolean>(labels.length).fill(false);
    order.forEach((i, k) => { keep[i] = ok[k]!; });
    return keep;
  };
  const h = run("horizontal");
  const left = (k: boolean[]): number => k.filter((v) => !v).length;
  if (left(h) === 0) return { orientation: "horizontal", keep: h, leftOut: 0 };
  const v = run("vertical");
  return left(h) < left(v) ? { orientation: "horizontal", keep: h, leftOut: left(h) } : { orientation: "vertical", keep: v, leftOut: left(v) };
}
