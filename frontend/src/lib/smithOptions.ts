// The Smith chart's saved options (`PlotView.chart`, kind "smith"), the transformation from the columns to the reflection
// coefficient, and the ONE geometry (grid circles, arcs, labels) the canvas and the export both read.
//
// The mathematics. With the normalised impedance z = Z / Z0 = r + jx the reflection coefficient is
//     Gamma = (z - 1) / (z + 1),   |Gamma| <= 1 exactly when r >= 0,
// z = 0 (short) is Gamma = -1, z = infinity (open) is +1, z = 1 (matched) is 0, and the standing-wave ratio is
//     SWR = (1 + |Gamma|) / (1 - |Gamma|)   (infinite on the rim).
// The impedance grid is the circles of constant r (centre r/(1+r), radius 1/(1+r)) and the arcs of constant x (centre (1, 1/x),
// radius 1/|x|, the part inside the unit circle). The ADMITTANCE grid is the same picture turned by 180 degrees about the centre
// (y = 1/z gives Gamma_y = -Gamma_z): the data stay where Gamma puts them, only the grid and its labels move.
//
// Inputs (the user picks; the caption under the chart says which was read, so a wrong choice shows):
//   "rx"   two columns R and X in ohm, z = (R + jX) / Z0 (Z0 positive and real, part of the saved view);
//   "norm" two columns r and x already divided by Z0;
//   "s11"  two columns, the real and the imaginary part of Gamma (S11);
//   "mag"  two columns, the magnitude and the angle of Gamma (degrees, or radians).
// A point with |Gamma| > 1 (R < 0, or an active device given as S11) lies OUTSIDE the unit circle: it is not drawn, never clamped,
// and the note under the chart counts them. A missing cell has no place: it breaks the line.
//
// LAZY: imported by the Smith stage, its popup and the export builder only. Saved options are validated when READ.

export type SmithInput = "rx" | "norm" | "s11" | "mag";

export interface SmithOptions {
  /** What the two columns hold; absent = "rx". */
  input?: Exclude<SmithInput, "rx">;
  /** The angle of a "mag" input is in radians; absent = degrees. */
  radians?: true;
  /** The reference impedance in ohm (positive, real); absent = 50. Divides R and X of an "rx" input. */
  z0?: number;
  /** The grid is the admittance grid (the impedance grid turned by 180 degrees); absent = impedance. */
  admittance?: true;
  /** The two columns (dataset channel indexes: first, second); absent = the first two numeric plotted columns. */
  cols?: [number, number];
  /** Label every n-th drawn point with the text of column `labels`; absent = no labels. */
  labelEvery?: number;
  /** The column the point labels come from (-1 the X column, 0.. a channel, -2 - k a text column); absent = X (the frequency). */
  labels?: number;
}

export const SMITH_Z0 = 50;
/** The values of the grid circles and arcs (normalised r and x), as the usual printed chart. */
export const SMITH_VALUES: readonly number[] = [0.2, 0.5, 1, 2, 5];
/** A Gamma over this is outside the unit circle (a little slack for rounding, so R = 0 stays on the rim). */
const OUTSIDE = 1 + 1e-9;

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const wholeIn = (v: unknown, lo: number, hi: number): v is number => finite(v) && Number.isInteger(v) && v >= lo && v <= hi;

export function readSmithOptions(raw: unknown): SmithOptions {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  const out: SmithOptions = {};
  if (o.input === "norm" || o.input === "s11" || o.input === "mag") out.input = o.input;
  if (o.radians === true && o.input === "mag") out.radians = true;
  if (finite(o.z0) && o.z0 > 0 && o.z0 !== SMITH_Z0) out.z0 = o.z0;
  if (o.admittance === true) out.admittance = true;
  if (Array.isArray(o.cols) && o.cols.length === 2 && wholeIn(o.cols[0], 0, 100000) && wholeIn(o.cols[1], 0, 100000) && o.cols[0] !== o.cols[1]) out.cols = [o.cols[0], o.cols[1]];
  if (wholeIn(o.labelEvery, 1, 1000)) out.labelEvery = o.labelEvery;
  if (wholeIn(o.labels, -1000, 100000) && o.labels !== -1) out.labels = o.labels;
  return out;
}

export type Cx = readonly [number, number];

/** Gamma = (z - 1) / (z + 1) for z = r + jx; null where it does not exist (z = -1, a pole, or a non-finite z). z = infinity (r or x
 *  infinite) is the open circuit, Gamma = 1. */
export function gammaOfZ(r: number, x: number): Cx | null {
  if (Number.isNaN(r) || Number.isNaN(x)) return null;
  if (!Number.isFinite(r) || !Number.isFinite(x)) return [1, 0];
  const dr = r + 1, den = dr * dr + x * x;
  if (den === 0) return null;
  return [((r - 1) * dr + x * x) / den, (x * dr - (r - 1) * x) / den];
}

/** z = (1 + Gamma) / (1 - Gamma) as [r, x]; the rim (Gamma = 1) is the open circuit, r and x infinite. */
export function zOfGamma(g: Cx): Cx {
  const den = (1 - g[0]) ** 2 + g[1] ** 2;
  if (den === 0) return [Infinity, 0];
  return [(1 - g[0] * g[0] - g[1] * g[1]) / den, (2 * g[1]) / den];
}

/** The standing-wave ratio of a Gamma: (1 + |Gamma|) / (1 - |Gamma|), Infinity on the rim. */
export function swrOfGamma(g: Cx): number {
  const m = Math.hypot(g[0], g[1]);
  return m >= 1 ? Infinity : (1 + m) / (1 - m);
}

/** What two cells give for `options`: Gamma, or null when a cell is missing; `outside` when |Gamma| > 1. */
export function gammaOfCells(options: SmithOptions, a: number | undefined, b: number | undefined): { gamma: Cx | null; outside: boolean } {
  if (a === undefined || b === undefined || Number.isNaN(a) || Number.isNaN(b)) return { gamma: null, outside: false };
  let g: Cx | null;
  switch (options.input) {
    case "s11": g = [a, b]; break;
    case "mag": { const t = options.radians ? b : (b * Math.PI) / 180; g = [a * Math.cos(t), a * Math.sin(t)]; break; }
    case "norm": g = gammaOfZ(a, b); break;
    default: { const z0 = options.z0 ?? SMITH_Z0; g = gammaOfZ(a / z0, b / z0); }
  }
  if (g === null || !Number.isFinite(g[0]) || !Number.isFinite(g[1])) return { gamma: null, outside: g === null };
  return Math.hypot(g[0], g[1]) > OUTSIDE ? { gamma: g, outside: true } : { gamma: g, outside: false };
}

/** The sentence under the chart: what the two columns were read as, so a wrong choice is visible. */
export function smithCaption(options: SmithOptions, nameA: string, nameB: string): string {
  const grid = options.admittance ? "admittance" : "impedance";
  switch (options.input) {
    case "s11": return `Γ = S11 = ${nameA} + j ${nameB}  ·  ${grid} grid`;
    case "mag": return `Γ = ${nameA} ∠ ${nameB} (${options.radians ? "rad" : "°"})  ·  ${grid} grid`;
    case "norm": return `z = ${nameA} + j ${nameB} (normalised)  ·  Γ = (z − 1) / (z + 1)  ·  ${grid} grid`;
    default: return `z = (${nameA} + j ${nameB}) / Z0, Z0 = ${options.z0 ?? SMITH_Z0} Ω  ·  Γ = (z − 1) / (z + 1)  ·  ${grid} grid`;
  }
}

/** The note under the chart: what is left out (rows dropped by exclusion or filter, points outside the unit circle). */
export function smithNote(dropped: number, outside: number): string | null {
  const parts: string[] = [];
  if (dropped > 0) parts.push(`${dropped} row${dropped === 1 ? "" : "s"} left out (excluded or filtered)`);
  if (outside > 0) parts.push(`${outside} point${outside === 1 ? "" : "s"} outside the unit circle (R < 0, or |Γ| > 1: an active device), not drawn`);
  return parts.length ? parts.join("; ") : null;
}

/** Why no Smith chart can be drawn, or null. */
export function smithRefusal(rows: number, columns: number): string | null {
  if (columns < 2) return "A Smith chart needs two numeric columns: R and X, or the real and imaginary part of S11.";
  if (rows < 1) return "A Smith chart needs at least one row.";
  return null;
}

// ── The grid ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A circle of the grid, in Gamma coordinates (x right, y UP), as the renderers draw it whole. */
export interface GridCircle { cx: number; cy: number; r: number }
/** An arc of a circle: from angle `a0` to `a1`, degrees, counter-clockwise, the part inside the unit circle. */
export interface GridArc extends GridCircle { a0: number; a1: number }
/** A grid label: at (x, y) in Gamma coordinates, the text, how it hangs off that point (alignment and an offset in px, y UP). */
export interface GridLabel { x: number; y: number; text: string; ha: "left" | "center" | "right"; va: "top" | "center" | "bottom"; dx: number; dy: number }

export interface SmithGrid { circles: GridCircle[]; arcs: GridArc[]; labels: GridLabel[] }

const deg = (rad: number): number => (rad * 180) / Math.PI;
const num = (v: number): string => String(Number(v.toPrecision(3)));

/** The grid of the chart: the impedance grid, or (`admittance`) the same turned by 180 degrees about the centre. */
export function smithGrid(admittance: boolean, values: readonly number[] = SMITH_VALUES): SmithGrid {
  const s = admittance ? -1 : 1; // the 180-degree turn: (x, y) -> (-x, -y)
  const circles: GridCircle[] = [];
  const arcs: GridArc[] = [];
  const labels: GridLabel[] = [];
  for (const v of values) {
    const cx = s * (v / (1 + v)), r = 1 / (1 + v);
    circles.push({ cx, cy: 0, r });
    // the value stands where the circle meets the real axis on the far side from the open circuit: z = v, Gamma = (v - 1) / (v + 1)
    labels.push({ x: s * ((v - 1) / (v + 1)), y: 0, text: num(v), ha: "center", va: "top", dx: 0, dy: -3 });
  }
  for (const v of values) {
    for (const sign of [1, -1]) {
      const x = sign * v;
      const cy = s * (1 / x), cx = s * 1, r = 1 / v;
      const rim: Cx = [s * ((x * x - 1) / (x * x + 1)), s * ((2 * x) / (x * x + 1))]; // Gamma of z = jx, where the arc meets the rim
      // the arc runs from the rim to the pole of its grid: (1, 0) on the impedance chart, (-1, 0) on the turned admittance chart
      const a1 = Math.atan2(rim[1] - cy, rim[0] - cx), a2 = Math.atan2(0 - cy, s - cx);
      let d = a2 - a1; // the way round that stays inside the unit circle is the short one
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d <= -Math.PI) d += 2 * Math.PI;
      const from = d >= 0 ? a1 : a2;
      arcs.push({ cx, cy, r, a0: deg(from), a1: deg(from + Math.abs(d)) });
      const c = rim[0], sn = rim[1];
      labels.push({ x: rim[0], y: rim[1], text: `${x > 0 ? "+" : "−"}j${num(v)}`, ha: c > 0.25 ? "left" : c < -0.25 ? "right" : "center", va: sn > 0.25 ? "bottom" : sn < -0.25 ? "top" : "center", dx: c * 5, dy: sn * 5 });
    }
  }
  return { circles, arcs, labels };
}

/** The renderer's own fields for the grid and caption (`SmithSpec`): the same numbers the canvas draws with. */
export function smithWire(grid: SmithGrid): Record<string, unknown> {
  return { circles: grid.circles, arcs: grid.arcs, labels: grid.labels };
}
