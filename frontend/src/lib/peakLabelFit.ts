// The geometry the peak-label placement shares: a box and the drawn curve's samples bucketed for a fast "is anything in this box".
// Boxes are in canvas px; lib/peakLabelPlace.ts decides, lib/peakLabelLive.ts reads the live plot.

export interface Rect { x0: number; y0: number; x1: number; y1: number }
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
