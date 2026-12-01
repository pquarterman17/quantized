// "Open in Map analysis" for a committed peaks / ROI-volume table: what the
// result records of the MAP it ran on, and how the recorded settings (and, for a
// volume over a drawn polygon, the polygon itself) come back. Pure.
//
// The polygon is recorded in the request's `region` (vertices in the map's data
// coordinates); the extra recorded beside it names the space and plain-map axes
// it was drawn on and a signature of the map's grid. FAIL CLOSED: the settings
// (and the polygon) are restored only when the map in front of the tool is the
// SAME map grid on the same three channels. A polygon is never reinterpreted on
// other axes or on a different grid: a refused reopen leaves the working shape
// alone and says why.

import type { ReopenSeed } from "./committedOutputReopen";
import type { RoiSpace } from "./mapBoxSpace";
import type { RoiPolygon, Vertex } from "./roiPolygon";
import type { DataStruct } from "./types";

/** The Map analysis form fields a reopen restores (a subset of the panel's form, same names and types). */
export interface MapFormSeed {
  mode: "peaks" | "volume";
  model: "gaussian" | "lorentzian";
  rotate: boolean;
  nPeaks: string; threshold: string; minSep: string; smooth: string; window: string;
  x0: string; x1: string; y0: string; y1: string;
  bg: "none" | "constant" | "plane";
  bgValue: string;
  border: string;
  skipEmpty: boolean;
  rule: "pixel" | "trapezoid";
  polygon: Vertex[] | null;
}

const boundText = (v: number): string => String(Number(v.toPrecision(12)));

export type MapColumns = readonly [number, number, number];

/** The map a result ran on: the three channel names and a hash of its grid (the distinct X and Y node values). */
export interface MapSignature {
  labels: [string, string, string];
  nx: number;
  ny: number;
  hash: string;
}

/** FNV-1a (32 bit) over the exact text of each distinct node value; the same stored map hashes the same. */
// levels-allowlist: the distinct grid node values of a map axis, not a column's category levels.
function hashNodes(values: readonly number[]): { n: number; hash: number } {
  const nodes = [...new Set(values.filter(Number.isFinite))].sort((a, b) => a - b);
  let h = 0x811c9dc5;
  for (const v of nodes) {
    for (const ch of `${v};`) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
  }
  return { n: nodes.length, hash: h >>> 0 };
}

/** The signature of `data` on the channels `cols` (column indexes of the stored map). */
export function mapSignature(data: DataStruct, cols: MapColumns): MapSignature {
  const x = hashNodes(data.values.map((row) => row[cols[0]] as number));
  const y = hashNodes(data.values.map((row) => row[cols[1]] as number));
  return {
    labels: [data.labels[cols[0]] ?? "", data.labels[cols[1]] ?? "", data.labels[cols[2]] ?? ""],
    nx: x.n, ny: y.n, hash: `${x.hash.toString(16)}-${y.hash.toString(16)}`,
  };
}

/** The unkeyed state `commitComputedOutput` records for Map analysis so the result can reopen. */
export function mapReopenExtra(data: DataStruct, cols: MapColumns, polygon: RoiPolygon | null): Record<string, unknown> {
  return {
    map: mapSignature(data, cols),
    polygon: polygon ? { space: polygon.space, ...(polygon.axes ? { axes: [...polygon.axes] } : {}) } : null,
  };
}

const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
/** A recorded number as form text (a recorded null, "no value", is empty). */
const text = (v: unknown): string => (typeof v === "number" ? String(v) : "");
const SPACES: readonly string[] = ["angular", "q", "map"];

export interface MapAnalysisSeed {
  form: Partial<MapFormSeed>;
  cols: [number, number, number];
  signature: MapSignature;
  /** The polygon a volume ran on, as the working shape it was drawn as; null for a rectangle or a peaks result. */
  polygon: RoiPolygon | null;
}

function readSignature(value: unknown): MapSignature | null {
  const s = rec(value);
  const labels = s?.["labels"];
  if (!s || !Array.isArray(labels) || labels.length !== 3 || !labels.every((l) => typeof l === "string")) return null;
  if (typeof s["nx"] !== "number" || typeof s["ny"] !== "number" || typeof s["hash"] !== "string") return null;
  return { labels: labels as [string, string, string], nx: s["nx"], ny: s["ny"], hash: s["hash"] };
}

function readPolygon(region: Record<string, unknown>, shape: unknown): { points: Vertex[]; polygon: RoiPolygon } | null {
  const pts = region["points"];
  if (!Array.isArray(pts) || pts.length < 3) return null;
  const points: Vertex[] = [];
  for (const p of pts) {
    if (!Array.isArray(p) || p.length !== 2 || typeof p[0] !== "number" || typeof p[1] !== "number") return null;
    points.push([p[0], p[1]]);
  }
  const sh = rec(shape);
  if (!sh || typeof sh["space"] !== "string" || !SPACES.includes(sh["space"])) return null;
  const axes = sh["axes"];
  if (sh["space"] !== "map") return { points, polygon: { space: sh["space"] as RoiSpace, points } };
  if (!(Array.isArray(axes) && axes.length === 2 && axes.every((a) => typeof a === "string"))) return null;
  return { points, polygon: { space: "map", axes: [axes[0], axes[1]], points } };
}

function peaksSeed(s: ReopenSeed): Partial<MapFormSeed> | null {
  if (!["threshold", "min_separation", "smooth_sigma", "fit_window"].every((k) => typeof s[k] === "number")) return null;
  return {
    mode: "peaks", model: s["model"] === "lorentzian" ? "lorentzian" : "gaussian", rotate: s["rotate"] === true,
    nPeaks: text(s["n_peaks"]), threshold: text(s["threshold"]), minSep: text(s["min_separation"]),
    smooth: text(s["smooth_sigma"]), window: text(s["fit_window"]),
  };
}

/** The recorded settings read back completely, or null (the tool then opens without them). */
export function mapAnalysisSeed(settings: ReopenSeed | null, extra: ReopenSeed | null): MapAnalysisSeed | null {
  if (!settings) return null;
  const signature = readSignature(extra?.["map"]);
  const { x_col: xc, y_col: yc, z_col: zc } = settings;
  if (!signature || typeof xc !== "number" || typeof yc !== "number" || typeof zc !== "number") return null;
  const cols: [number, number, number] = [xc, yc, zc];
  if (settings["mode"] === "peaks") {
    const form = peaksSeed(settings);
    return form ? { form, cols, signature, polygon: null } : null;
  }
  const region = rec(settings["region"]);
  const bg = rec(settings["background"]);
  const rule = settings["rule"];
  if (settings["mode"] !== "volume" || !region || !bg || (rule !== "pixel" && rule !== "trapezoid") || typeof settings["border"] !== "number") return null;
  if (bg["kind"] !== "none" && bg["kind"] !== "constant" && bg["kind"] !== "plane") return null;
  const form: Partial<MapFormSeed> = {
    mode: "volume", rule, bg: bg["kind"], bgValue: typeof bg["value"] === "number" ? boundText(bg["value"]) : "",
    border: String(settings["border"]), skipEmpty: settings["on_nan"] === "skip",
  };
  if (region["kind"] === "polygon") {
    const read = readPolygon(region, extra?.["polygon"]);
    return read ? { form: { ...form, polygon: read.points }, cols, signature, polygon: read.polygon } : null;
  }
  const b = ["x0", "x1", "y0", "y1"].map((k) => region[k]);
  if (region["kind"] !== "rect" || !b.every((v) => typeof v === "number")) return null;
  const [x0, x1, y0, y1] = b.map((v) => boundText(v as number)) as [string, string, string, string];
  return { form: { ...form, x0, x1, y0, y1 }, cols, signature, polygon: null };
}

/** Why the recorded settings cannot be applied to `data` (null: it is the same map grid on the same channels). */
export function mapReopenProblem(seed: MapAnalysisSeed, data: DataStruct, name: string): string | null {
  const what = seed.polygon ? "polygon" : "region";
  if (!seed.cols.every((c) => Number.isInteger(c) && c >= 0 && c < data.labels.length)) {
    return `“${name}” no longer has the channels this result ran on (its columns changed), so the recorded ${what} is not applied to it.`;
  }
  const now = mapSignature(data, seed.cols);
  const moved = now.labels.findIndex((l, i) => l !== seed.signature.labels[i]);
  if (moved >= 0) {
    return `The channel “${seed.signature.labels[moved]}” is no longer at its place in “${name}” (the map's axes or channels changed), so the recorded ${what} is not applied to it.`;
  }
  if (now.nx !== seed.signature.nx || now.ny !== seed.signature.ny || now.hash !== seed.signature.hash) {
    return `“${name}” is on a different grid than the map this result ran on (${seed.signature.nx} x ${seed.signature.ny} nodes recorded, ${now.nx} x ${now.ny} now), so the recorded ${what} is not applied to it.`;
  }
  return null;
}
