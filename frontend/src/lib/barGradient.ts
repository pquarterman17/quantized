// A bar filled with a colour map (an imported Origin plot whose Pattern > Fill is a gradient, ledger F-1360): `SeriesStyle.fillGradient`,
// `{ dir, stops }` where `stops` is the 256 colours of Origin's map as `rrggbb` hex digits and `dir` Origin's `GradDirection` (0 to 7).
// Lazy, like `barLook.ts` (the marks chunk and the Stat Stage painter). The export is `calc/figure_bar_look.py` (wire `fill_gradient`); both
// read the same direction table (`tests/fixtures/wire/bar_gradient.json`).
//
// How the ramp lies on a bar (Origin's own 1,000 px pictures, per bar, positive and negative bars: `opju_bar_gradient.py`). `u` and `v`
// are the position inside the BAR'S OWN box, 0 at its left and top, and entry `255 * t` of the map is drawn there: dir 0 `t = v` (entry 0
// at the top, whatever the sign of the bar), 1 `1 - v`, 2 `u`, 3 `1 - u`, 4 `(u + v) / 2`, 5 `(1 - u + v) / 2`, 6 `|1 - 2v|`, 7 `1 - |1 - 2v|`.

export interface BarGradient {
  dir: number;
  stops: string;
}

export const GRADIENT_DIRECTIONS = 8;
const STOPS = /^(?:[0-9a-fA-F]{6}){2,256}$/;

/** The gradient `v` holds, or undefined when it is not one a picture proves (a bad key is read as absent, as on the export). */
export function cleanGradient(v: unknown): BarGradient | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const { dir, stops } = v as Partial<BarGradient>;
  if (typeof dir !== "number" || !Number.isInteger(dir) || dir < 0 || dir >= GRADIENT_DIRECTIONS) return undefined;
  return typeof stops === "string" && STOPS.test(stops) ? { dir, stops: stops.toLowerCase() } : undefined;
}

/** The map's colours as `#rrggbb`. */
export function gradientColours(g: BarGradient): string[] {
  const out: string[] = [];
  for (let i = 0; i < g.stops.length; i += 6) out.push(`#${g.stops.slice(i, i + 6)}`);
  return out;
}

/** The gradient line of direction `dir` over the unit box `[0,1]^2` and the map position `t` at fraction `p` along it. */
export function gradientAxis(dir: number): { x0: number; y0: number; x1: number; y1: number; t: (p: number) => number } {
  switch (dir) {
    case 1: return { x0: 0, y0: 0, x1: 0, y1: 1, t: (p) => 1 - p };
    case 2: return { x0: 0, y0: 0, x1: 1, y1: 0, t: (p) => p };
    case 3: return { x0: 0, y0: 0, x1: 1, y1: 0, t: (p) => 1 - p };
    case 4: return { x0: 0, y0: 0, x1: 1, y1: 1, t: (p) => p }; // (u + v) / 2 is the fraction along the corner-to-corner line of the unit box
    case 5: return { x0: 1, y0: 0, x1: 0, y1: 1, t: (p) => p }; // (1 - u + v) / 2
    case 6: return { x0: 0, y0: 0, x1: 0, y1: 1, t: (p) => Math.abs(1 - 2 * p) };
    case 7: return { x0: 0, y0: 0, x1: 0, y1: 1, t: (p) => 1 - Math.abs(1 - 2 * p) };
    default: return { x0: 0, y0: 0, x1: 0, y1: 1, t: (p) => p };
  }
}

/** The map position (0 to 1) at `(u, v)` of a bar's own box: what `paintGradientRect` draws there (the table in the header). */
export function gradientT(dir: number, u: number, v: number): number {
  const a = gradientAxis(dir);
  const dx = a.x1 - a.x0, dy = a.y1 - a.y0;
  return a.t(((u - a.x0) * dx + (v - a.y0) * dy) / (dx * dx + dy * dy));
}

const SAMPLES = 128;

/** The colour stops of `g` along its gradient line: `[offset, "#rrggbb"]`, the map's entry at each position `axis.t(offset)`. Canvas and SVG share it. */
export function gradientStopList(g: BarGradient): [number, string][] {
  const colours = gradientColours(g);
  const axis = gradientAxis(g.dir);
  const out: [number, string][] = [];
  for (let k = 0; k <= SAMPLES; k++) {
    const p = k / SAMPLES;
    out.push([p, colours[Math.min(colours.length - 1, Math.round(axis.t(p) * (colours.length - 1)))]]);
  }
  return out;
}

/** Fill the screen rect `(x, y, w, h)` with `g`: the ramp over the rect's OWN box (a negative `h` is read as the rect it covers, entry 0 at its top). */
export function paintGradientRect(ctx: CanvasRenderingContext2D, g: BarGradient, x: number, y: number, w: number, h: number): void {
  const left = Math.min(x, x + w), top = Math.min(y, y + h), width = Math.abs(w), height = Math.abs(h);
  if (!(width > 0 && height > 0)) return;
  const axis = gradientAxis(g.dir);
  ctx.save();
  ctx.translate(left, top);
  ctx.scale(width, height); // the unit box: a diagonal then runs corner to corner whatever the bar's shape
  const grad = ctx.createLinearGradient(axis.x0, axis.y0, axis.x1, axis.y1);
  for (const [p, c] of gradientStopList(g)) grad.addColorStop(p, c);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1, 1);
  ctx.restore();
}
