// The colour bar of the two filled kinds shows the bands the map is filled with: the same edges and colours, the two end
// bands included when they exist, and ticks at the major levels, thinned when they would collide (`lib/mapLookContour.ts`
// gives the edges and the ticks; the export draws the same list). The other kinds keep the continuous bar.

import type { RGB } from "../../lib/colormap";
import { normalize } from "../../lib/colormap";
import type { ResolvedContours } from "../../lib/mapLookContour";

export interface BarBands {
  edges: number[];
  colours: (RGB | null)[];
  majors: number[];
}

/** The bands of a filled spec for a bar showing [lo, hi], or undefined for a kind with no fill. */
export function barBands(spec: ResolvedContours | null, colours: (RGB | null)[]): BarBands | undefined {
  return spec?.fill ? { edges: spec.fill, colours, majors: spec.majors } : undefined;
}

/** Fill each band's part of the bar: `pos(f)` maps a position 0..1 along the bar to its rectangle. */
export function paintBands(ctx: CanvasRenderingContext2D, b: BarBands, lo: number, hi: number, logZ: boolean, rect: (f0: number, f1: number) => [number, number, number, number]): void {
  b.colours.forEach((rgb, k) => {
    if (!rgb) return;
    const f0 = Math.max(0, Math.min(1, normalize(b.edges[k], lo, hi, logZ) ?? 0));
    const f1 = Math.max(0, Math.min(1, normalize(b.edges[k + 1], lo, hi, logZ) ?? 0));
    if (f1 <= f0) return;
    ctx.fillStyle = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
    const [x, y, w, h] = rect(f0, f1);
    ctx.fillRect(x, y, w, h);
  });
}

/** The ticks of a band bar `lenPx` long: the major levels inside [lo, hi], dropped when closer than `minGap` px to the one before. */
export function bandTicks(b: BarBands, lo: number, hi: number, logZ: boolean, lenPx: number, minGap: number, labelOf: (v: number) => string): { f: number; label: string }[] {
  const out: { f: number; label: string }[] = [];
  for (const v of b.majors) {
    const f = normalize(v, lo, hi, logZ);
    if (f === null || f < 0 || f > 1) continue;
    if (out.length && Math.abs(f - out[out.length - 1].f) * lenPx < minGap) continue;
    out.push({ f, label: labelOf(v) });
  }
  return out;
}
