// Model pane: pure helpers shared by the layer table, the stack picture and the
// constraints editor (no React, no store). Wire names are the positional names
// the fit route reads (`L{i}.{field}`, `S{k}.L{i}.{field}`); the pane shows
// layer names instead and converts at the edit boundary.

import type { LayerField, SampleId, WsModel } from "./reflWsTypes";
import { showsAngle } from "./reflWsAngle";

export const FIELD_LABEL: Record<LayerField, string> = {
  thickness: "thickness",
  sld: "SLD",
  isld: "iSLD",
  roughness: "roughness",
  msld: "mSLD",
  mangle: "angle",
  dead_above: "dead layer above",
  dead_below: "dead layer below",
};

/** The column heads: short symbols, the full names are their tooltips. */
export const FIELD_HEAD: Record<LayerField, string> = {
  thickness: "d (Å)",
  sld: "SLD (10⁻⁶)",
  isld: "iSLD (10⁻⁶)",
  roughness: "σ (Å)",
  msld: "mSLD (10⁻⁶)",
  mangle: "angle (°)",
  dead_above: "dead ↑",
  dead_below: "dead ↓",
};

export const FIELD_FULL: Record<LayerField, string> = {
  thickness: "Thickness",
  sld: "Scattering length density",
  isld: "Absorption (imaginary SLD)",
  roughness: "Roughness",
  msld: "Magnetic scattering length density",
  mangle: "Magnetisation angle from the guide field",
  dead_above: "Magnetic dead layer at the surface side of the layer",
  dead_below: "Magnetic dead layer at the substrate side of the layer",
};

export const FIELD_UNIT: Record<LayerField, string> = {
  thickness: "Å",
  sld: "10⁻⁶ Å⁻²",
  isld: "10⁻⁶ Å⁻²",
  roughness: "Å",
  msld: "10⁻⁶ Å⁻²",
  mangle: "deg",
  dead_above: "Å",
  dead_below: "Å",
};

/** SLD-type values are stored in Å⁻² and shown in 10⁻⁶ Å⁻², as the legacy table does. */
const SCALE: Record<LayerField, number> = { thickness: 1, sld: 1e6, isld: 1e6, roughness: 1, msld: 1e6, mangle: 1, dead_above: 1, dead_below: 1 }; // the angle is in degrees: never scaled

export function toShown(field: LayerField, v: number): number {
  return Number((v * SCALE[field]).toPrecision(12));
}

/** Every value cell shows at most this many characters ("-12.35", "-1.2e-7"). */
export const PARAM_CELL_CHARS = 6;
/** The input's width in px: PARAM_CELL_CHARS digits of the tabular face (7 px) and the box's padding and border (8 px). */
export const PARAM_CELL_WIDTH = PARAM_CELL_CHARS * 7 + 8;

/** The value as a cell shows it: the most significant digits (5 at most) that still fit the cell's characters.
 *  The stored number is untouched, the tooltip has it whole, and an edit that leaves the text as shown writes nothing. */
export function displayValue(field: LayerField, v: number): number {
  const shown = toShown(field, v);
  for (let digits = 5; digits > 1; digits--) {
    const n = Number(shown.toPrecision(digits));
    if (String(n).length <= PARAM_CELL_CHARS) return n;
  }
  return Number(shown.toPrecision(1));
}

export function fromShown(field: LayerField, v: number): number {
  return Number((v / SCALE[field]).toPrecision(12));
}

/** Row badges come from the caller (fit results, freshness), never from stored text. */
export type BadgeKind = "rhat" | "bound" | "undetermined" | "derived" | "stale";

export interface RowBadge {
  kind: BadgeKind;
  /** The field the badge is about, when it is about one. */
  field?: LayerField;
}

/** Badges by layer id. */
export type RowBadges = Readonly<Record<string, ReadonlyArray<RowBadge>>>;

export const BADGE_LABEL: Record<BadgeKind, string> = {
  rhat: "R-hat poor",
  bound: "At a bound",
  undetermined: "Not determined",
  derived: "Derived",
  stale: "Stale",
};

/** True when any curve is spin-resolved, so the magnetic SLD column applies. */
export function isPolarized(model: WsModel): boolean {
  return model.data.some((d) => d.channel.spin !== "none");
}

/** The fields shown as columns: mSLD only for polarized data, the angle only where it can matter (reflWsAngle). */
export function visibleFields(polarized: boolean, angle = false): LayerField[] {
  const base: LayerField[] = polarized ? ["thickness", "sld", "isld", "roughness", "msld"] : ["thickness", "sld", "isld", "roughness"];
  return angle ? [...base, "mangle"] : base;
}

/** Whether a field means anything on this row (the ambient and the substrate
 *  have no thickness; the ambient has no roughness). */
export function fieldApplies(field: LayerField, index: number, count: number): boolean {
  if (field === "dead_above" || field === "dead_below") return index > 0 && index < count - 1;
  if (field === "thickness") return index > 0 && index < count - 1;
  if (field === "roughness") return index > 0;
  return true;
}

export function roleLabel(index: number, count: number): string {
  if (index === 0) return "Ambient";
  if (index === count - 1) return "Substrate";
  return "Layer";
}

/** The sample ids that hold an override of `field` on a layer. */
export function overrideSamples(
  layer: WsModel["layers"][number],
  field: LayerField,
  samples: SampleId[],
): SampleId[] {
  return samples.filter((s) => s !== "S1" && layer.perSample[s]?.[field] !== undefined);
}

// ── constraint names ────────────────────────────────────────────────────────

const WIRE = /\b(?:(S[1-8]|B)\.)?L(\d+)\.(thickness|sld|isld|roughness|msld|mangle|dead_above|dead_below)\b/g;

function slug(name: string): string {
  const s = name.trim().replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
  if (!s) return "";
  return /^[A-Za-z_]/.test(s) ? s : `_${s}`;
}

/** One unique, expression-safe friendly name per layer name, in order (duplicates get a suffix). */
export function aliasesOf(names: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name, i) => {
    const base = slug(name) || `layer${i}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}_${n}`;
  });
}

/** One unique, expression-safe friendly name per layer row (duplicates get a suffix). */
export function layerAliases(model: WsModel): string[] {
  return aliasesOf(model.layers.map((l) => l.name));
}

/** The aliases of the first stack and of a mixture's second one (`B.`), for names that carry a stack tag. */
function stackAliases(model: WsModel): { first: string[]; second: string[] } {
  return { first: layerAliases(model), second: aliasesOf((model.mixture?.layers ?? []).map((l) => l.name)) };
}

/** `toFriendly` from layer names alone (the results pane has no model, only the names the fit ran with). */
export function friendlyByNames(text: string, first: readonly string[], second: readonly string[] = []): string {
  const alias = { first: aliasesOf(first), second: aliasesOf(second) };
  return text.replace(WIRE, (whole, tag: string | undefined, idx: string, field: string) => {
    const a = (tag === "B" ? alias.second : alias.first)[Number(idx)];
    return a === undefined ? whole : `${tag ? `${tag}.` : ""}${a}.${field}`;
  });
}

/** `L2.thickness` -> `Film.thickness` (and `S2.L2.sld` -> `S2.Film.sld`, `B.L1.sld` -> `B.Silicon.sld` by the second stack's names). */
export function toFriendly(text: string, model: WsModel): string {
  return friendlyByNames(text, model.layers.map((l) => l.name), (model.mixture?.layers ?? []).map((l) => l.name));
}

/** The inverse of `toFriendly`; text that names no layer is left as typed. */
export function toWire(text: string, model: WsModel): string {
  const alias = stackAliases(model);
  return text.replace(
    /\b(?:(S[1-8]|B)\.)?([A-Za-z_][A-Za-z0-9_]*)\.(thickness|sld|isld|roughness|msld|mangle|dead_above|dead_below)\b/g,
    (whole, tag: string | undefined, name: string, field: string) => {
      const at = (tag === "B" ? alias.second : alias.first).indexOf(name);
      return at < 0 ? whole : `${tag ? `${tag}.` : ""}L${at}.${field}`;
    },
  );
}

export interface TargetOption {
  /** The wire name stored on the constraint. */
  value: string;
  label: string;
}

/** Every parameter a constraint may set: layer fields per sample, then the globals. */
export function targetOptions(model: WsModel, polarized: boolean): TargetOption[] {
  const out: TargetOption[] = [];
  const fields = visibleFields(polarized, showsAngle(model));
  for (const s of model.samples) {
    const prefix = s.id === "S1" ? "" : `${s.id}.`;
    model.layers.forEach((l, i) => {
      for (const f of fields) {
        if (!fieldApplies(f, i, model.layers.length)) continue;
        out.push({ value: `${prefix}L${i}.${f}`, label: `${model.samples.length === 1 ? "" : `${s.label} `}${l.name} ${FIELD_LABEL[f]}` });
      }
    });
  }
  // A second domain with its own magnetic profile: its own values can be set by a constraint too.
  for (const [i, l] of (model.mixture?.layers ?? []).entries()) {
    if (!model.mixture?.own?.includes(model.layers[i]?.id ?? "")) continue;
    for (const f of ["msld", "mangle"] as const) out.push({ value: `B.L${i}.${f}`, label: `Second domain ${l.name} ${FIELD_LABEL[f]}` });
  }
  out.push({ value: "scale", label: "Scale" }, { value: "background", label: "Background" });
  return out;
}

/** A readable name for a stored wire target (falls back to the wire text). */
export function targetLabel(target: string, model: WsModel, polarized: boolean): string {
  return targetOptions(model, polarized).find((o) => o.value === target)?.label ?? toFriendly(target, model);
}
