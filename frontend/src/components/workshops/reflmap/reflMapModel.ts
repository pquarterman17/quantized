// "Detector map to reflectivity": the settings as typed, what the backend is
// sent, the smallest-error rule, the band/window geometry and the worksheet the
// curve is saved as. Pure.

import type { ReflMapDetails, ReflMapOptions } from "../../../lib/api/reflMap";
import { sanitizeBindings } from "../../../lib/errorRolesSanitize";
import { EXTENSION } from "../../../lib/nameTail";
import type { DataStruct } from "../../../lib/types";

export const PRODUCER = { id: "refl-map", label: "Detector map to reflectivity", version: 1 } as const;

/** Every field as typed; "" means the automatic value. Recorded with the curve and restored by "Open in". */
export interface Form {
  band: string;
  background: "line" | "mean";
  directBeam: string;
  directBeamErr: string;
  footprint: boolean;
  beamWidth: string;
  sampleLength: string;
  profile: "tophat" | "gaussian";
  deadTime: string; // microseconds
  applyOffset: boolean;
  gap: string;
  window: string;
  minError: string; // percent of R
  ridgeOffset: string;
  maxOffset: string;
  followTrend: boolean;
  maskBeam: boolean;
  resolution: "auto" | "slits" | "given" | "none";
  divergence: string;
  wavelength: string;
}

export const DEFAULT_FORM: Form = {
  band: "", background: "line", directBeam: "", directBeamErr: "", footprint: false, beamWidth: "", sampleLength: "",
  profile: "tophat", deadTime: "", applyOffset: false, gap: "", window: "", minError: "", ridgeOffset: "",
  maxOffset: "", followTrend: false, maskBeam: true, resolution: "auto", divergence: "", wavelength: "",
};

/** A recorded form, field by field: anything missing or of another type keeps its default. */
export function restoreForm(raw: unknown): Form {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out: Record<string, unknown> = { ...DEFAULT_FORM };
  for (const k of Object.keys(DEFAULT_FORM)) if (typeof o[k] === typeof out[k]) out[k] = o[k];
  return out as unknown as Form;
}

export function num(text: string): number | null {
  const v = Number(text);
  return text.trim() !== "" && Number.isFinite(v) ? v : null;
}
const positive = (text: string): number | null => { const v = num(text); return v !== null && v > 0 ? v : null; };

/** The typed numbers: their label in the window, and whether 0 means something. */
const TYPED: readonly { key: keyof Form; label: string; zero?: boolean; signed?: boolean; when?: (f: Form) => boolean }[] = [
  { key: "band", label: "Band" }, { key: "directBeam", label: "Direct beam" }, { key: "directBeamErr", label: "Direct beam error", zero: true },
  { key: "deadTime", label: "Dead time", zero: true }, { key: "gap", label: "Gap", zero: true }, { key: "window", label: "Window" },
  { key: "minError", label: "Smallest error", zero: true }, { key: "ridgeOffset", label: "Beam position", signed: true }, { key: "maxOffset", label: "Search range" },
  { key: "wavelength", label: "Wavelength" }, { key: "beamWidth", label: "Beam", when: (f) => f.footprint }, { key: "sampleLength", label: "Sample", when: (f) => f.footprint },
  { key: "divergence", label: "Angle spread", when: (f) => f.resolution === "given" },
];

/** The first typed value that cannot be used, in words, or null. Without this the automatic value was used in its place while
 *  the box still showed the typed one, and the curve was saved with it. */
export function formProblem(f: Form): string | null {
  for (const { key, label, zero, signed, when } of TYPED) {
    const text = String(f[key]).trim();
    if (text === "" || (when && !when(f))) continue;
    const v = num(text);
    if (v === null || (!signed && (zero ? v < 0 : v <= 0))) return `${label}: "${text}" is not a number${signed ? "" : zero ? " of 0 or more" : " above 0"}. Correct it, or clear the box for the automatic value.`;
  }
  return f.resolution === "given" && f.divergence.trim() === "" ? "Type the angle spread, or choose another resolution." : null;
}

/** What a footprint that is switched on still lacks ("" when nothing). */
export function footprintMissing(f: Form): string {
  return f.footprint && !(positive(f.beamWidth) && positive(f.sampleLength)) ? "Type the beam width and sample length." : "";
}

export function toOptions(f: Form): ReflMapOptions {
  const o: ReflMapOptions = {};
  if (f.background === "mean") o.background = "mean";
  const band = positive(f.band);
  if (band) o.bandHalfWidth = band;
  const gap = num(f.gap);
  if (gap !== null && gap >= 0) o.gap = gap;
  const win = positive(f.window);
  if (win) o.window = win;
  const i0 = positive(f.directBeam);
  if (i0) {
    o.incidentRate = i0;
    const e = positive(f.directBeamErr);
    if (e) o.incidentRateErr = e;
  }
  if (f.footprint && !footprintMissing(f)) {
    Object.assign(o, { footprint: true, beamWidth: Number(f.beamWidth), sampleLength: Number(f.sampleLength), profile: f.profile });
  }
  const dead = positive(f.deadTime);
  if (dead) o.deadTime = dead * 1e-6;
  if (f.applyOffset) o.useEstimatedOffset = true;
  const ridge = num(f.ridgeOffset);
  if (ridge !== null) o.ridgeOffset = ridge;
  const search = positive(f.maxOffset);
  if (search) o.maxOffset = search;
  if (f.followTrend) o.followTrend = true;
  if (!f.maskBeam) o.directBeam = false;
  if (f.resolution !== "auto" && !(f.resolution === "given" && !positive(f.divergence))) o.resolution = f.resolution;
  if (f.resolution === "given" && positive(f.divergence)) o.divergenceSigma = Number(f.divergence);
  const lam = positive(f.wavelength);
  if (lam) o.wavelength = lam;
  return o;
}

/** dR never below `percent` of |R|. Off ("" or 0): the curve as computed. */
export function withSmallestError(curve: DataStruct, percent: string): DataStruct {
  const p = positive(percent);
  const [r, dr] = [curve.labels.indexOf("R"), curve.labels.indexOf("dR")];
  if (!p || r < 0 || dr < 0) return curve;
  return {
    ...curve,
    values: curve.values.map((row) => {
      const floor = (p / 100) * Math.abs(row[r]);
      if (!(row[dr] < floor)) return row;
      const next = row.slice();
      next[dr] = floor;
      return next;
    }),
  };
}

export interface BandGeometry { half: number; gap: number; win: number }

/** The band and windows to draw: what is typed (or being dragged) now, else what the last extraction used. */
export function geometry(f: Form, used: ReflMapDetails["band"]): BandGeometry {
  const half = positive(f.band) ?? used.half_width_deg;
  const typedGap = num(f.gap);
  const gap = typedGap !== null && typedGap >= 0 ? typedGap : used.gap_deg;
  // The automatic window follows the band, as the backend's does.
  const win = positive(f.window) ?? Math.max(2 * half, 8 * used.channel_deg);
  return { half, gap, win };
}

export type Edge = "half" | "gap" | "win";

/** The settings after an edge is dragged to `distance` (deg) from the band centre. */
export function dragEdge(edge: Edge, distance: number, g: BandGeometry, channel: number): Partial<Form> {
  const d = Math.abs(distance);
  const text = (v: number): string => v.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
  if (edge === "half") return { band: text(Math.max(d, channel / 2)) };
  if (edge === "gap") return { gap: text(Math.max(d - g.half, 0)) };
  return { window: text(Math.max(d - g.half - g.gap, 4 * channel)) };
}

const stem = (name: string): string => name.replace(EXTENSION, "");

/** The worksheet the curve is saved as. `problems` are the reasons of a "Do not use". */
export function savedCurve(curve: DataStruct, source: string, form: Form, problems: string[] | null) {
  const data: DataStruct = { ...withSmallestError(curve, form.minError), metadata: { ...curve.metadata, refl_map: { map: source, form: { ...form } } } };
  const errorRoles = sanitizeBindings(data.metadata["error_roles"], data.labels.length) ?? undefined;
  return {
    name: `${stem(source)} reflectivity${problems ? " (do not use)" : ""}`,
    data,
    errorRoles,
    patch: problems ? { notes: `Do not use this curve. ${problems.join(". ")}.`, tags: ["do not use"] } : undefined,
  };
}
