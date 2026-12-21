// Reflectometry workspace: the results pane's rows and the model pane's row
// badges, both read from one fit response. Pure: no React, no store.
//
// Rows are listed per sample, each with its value and, where the data
// determine it, a standard error. A parameter set by an expression is
// "derived": it has a value and no error bar (the backend reports none, and
// a made-up one would be wrong). Badges are keyed by layer id (positions
// change when rows are reordered; ids do not), in the shape the model pane's
// `badges` prop takes.

import type { ReflFitParamResult } from "../../../lib/api/reflectivity";
import { roundToError, sigFigs, timesTen } from "../../../lib/fitValueFormat";
import type { LayerField } from "../../../lib/reflWsModel";
import type { SavedPosterior } from "../reflectivity/reflPosterior";

export type BadgeKind = "rhat" | "bound" | "undetermined" | "derived" | "stale";

export const BADGE_TEXT: Record<BadgeKind, string> = {
  rhat: "R-hat poor",
  bound: "at a bound",
  undetermined: "not determined",
  derived: "derived",
  stale: "stale",
};

export interface ResultBadge {
  kind: BadgeKind;
  field?: LayerField;
}

export type ResultBadges = Readonly<Record<string, ReadonlyArray<ResultBadge>>>;

/** A fitted parameter as the workspace's response carries it (`derived`/`expr` are additive). */
export type WsParamResult = ReflFitParamResult & { derived?: boolean | null; expr?: string | null };

export interface ResultRow {
  name: string;
  label: string;
  group: string;
  value: number;
  /** Null for a derived parameter and wherever the data give none. */
  stderr: number | null;
  derived: boolean;
  expr: string | null;
  tie: string | null;
  /** The value as text (rounded with its error), the error as text ("–" when not determined; "derived" for an expression), and the unit. */
  valueText: string;
  errorText: string;
  unit: string;
  flags: BadgeKind[];
}

export interface ResultGroup {
  id: string;
  label: string;
  rows: ResultRow[];
}

export interface ResultsContext {
  /** Layer ids by position: `layerIds[i]` is the layer whose wire name is `L{i}`. */
  layerIds: readonly string[];
  /** Layer names by position, for readable row labels. */
  layerNames?: readonly string[];
  samples?: readonly { id: string; label: string }[];
  posterior?: SavedPosterior | null;
  stale?: boolean;
}

const FIELDS: readonly LayerField[] = ["thickness", "sld", "isld", "roughness", "msld"];
const FIELD_WORD: Record<string, string> = { thickness: "thickness", sld: "SLD", isld: "absorption", roughness: "roughness", msld: "magnetic SLD" };
const FIELD_UNIT: Record<string, string> = { thickness: "Å", roughness: "Å" };
/** SLD-type fields are shown in 10⁻⁶ Å⁻², like the model table. */
const SLD_FIELDS = new Set(["sld", "isld", "msld"]);
export const SLD_UNIT = `${timesTen(-6).slice(1)} Å⁻²`;
const DASH = "–";

/** "value" and "± error" for one fitted parameter: the error to 2 significant figures (1 above 3.54), the value to the
 *  same decimal place (lib/fitValueFormat roundToError). No usable error: the value alone and "–". */
export function formatFitted(name: string, value: number, stderr: number | null, derived: boolean): { valueText: string; errorText: string; unit: string } {
  const field = parseResultName(name).field;
  const sld = SLD_FIELDS.has(field);
  const k = sld ? 1e6 : 1;
  const unit = sld ? SLD_UNIT : (FIELD_UNIT[field] ?? "");
  const v = value * k;
  const plainValue = sigFigs(v, 5);
  if (derived) return { valueText: plainValue, errorText: "derived", unit };
  if (stderr == null || !Number.isFinite(stderr) || stderr <= 0) return { valueText: plainValue, errorText: DASH, unit };
  const r = roundToError(v, stderr * k);
  if (!r) return { valueText: plainValue, errorText: `± ${sigFigs(stderr * k, 2)}`, unit };
  return { valueText: r.mag === 0 ? r.value : `${r.value}e${r.mag}`, errorText: `± ${r.mag === 0 ? r.error : `${r.error}e${r.mag}`}`, unit };
}
const NAME = /^(?:(S[1-8])\.)?L(\d+)\.(.+)$/;

export const SHARED = "shared";
const OTHER = "other";

interface Parsed {
  group: string;
  layer: number | null;
  field: string;
}

export function parseResultName(name: string): Parsed {
  const m = NAME.exec(name);
  if (m) return { group: m[1] ?? "S1", layer: Number(m[2]), field: m[3] };
  if (name === "scale" || name === "background") return { group: SHARED, layer: null, field: name };
  return { group: OTHER, layer: null, field: name };
}

function flagsOf(p: WsParamResult, post: Map<string, boolean>): BadgeKind[] {
  const out: BadgeKind[] = [];
  if (p.derived) out.push("derived");
  if (p.not_determined) out.push("undetermined");
  else if (p.at_bound) out.push("bound");
  if (post.get(p.name)) out.push("rhat");
  return out;
}

/** The parameters worth listing: the free ones, tied ones and derived ones. */
export function shownParams(params: readonly WsParamResult[]): WsParamResult[] {
  return params.filter((p) => p.vary || p.tie || p.derived);
}

export function resultGroups(params: readonly WsParamResult[], ctx: ResultsContext): ResultGroup[] {
  const post = new Map((ctx.posterior?.parameters ?? []).map((p) => [p.name, p.rhat_flag]));
  const groups = new Map<string, ResultRow[]>();
  for (const p of shownParams(params)) {
    const at = parseResultName(p.name);
    const layerName = at.layer != null ? ctx.layerNames?.[at.layer] : undefined;
    const label =
      at.layer != null ? `${layerName || `layer ${at.layer}`} ${FIELD_WORD[at.field] ?? at.field}` : at.field;
    const row: ResultRow = {
      name: p.name,
      label,
      group: at.group,
      value: p.value,
      stderr: p.derived ? null : p.stderr,
      derived: !!p.derived,
      expr: p.expr ?? null,
      tie: p.tie,
      ...formatFitted(p.name, p.value, p.stderr, !!p.derived),
      flags: flagsOf(p, post),
    };
    groups.set(at.group, [...(groups.get(at.group) ?? []), row]);
  }
  const rank = (id: string): number => (id === SHARED ? 100 : id === OTHER ? 101 : Number(id.slice(1)));
  return [...groups.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]))
    .map(([id, rows]) => ({
      id,
      label: id === SHARED ? "Shared" : id === OTHER ? "Other" : (ctx.samples?.find((s) => s.id === id)?.label || id),
      rows,
    }));
}

/** Row badges by layer id, for the model pane. A stale fit marks every layer it fitted. */
export function resultBadges(params: readonly WsParamResult[], ctx: ResultsContext): ResultBadges {
  const out: Record<string, ResultBadge[]> = {};
  const post = new Map((ctx.posterior?.parameters ?? []).map((p) => [p.name, p.rhat_flag]));
  const add = (id: string, b: ResultBadge): void => {
    const list = (out[id] ??= []);
    if (!list.some((x) => x.kind === b.kind && x.field === b.field)) list.push(b);
  };
  for (const p of shownParams(params)) {
    const at = parseResultName(p.name);
    const id = at.layer != null ? ctx.layerIds[at.layer] : undefined;
    if (!id) continue;
    const field = FIELDS.find((f) => f === at.field);
    for (const kind of flagsOf(p, post)) add(id, field ? { kind, field } : { kind });
    if (ctx.stale) add(id, { kind: "stale" });
  }
  return out;
}

/** The fitted values by wire name (derived ones left out: they follow their expression), for "Apply to model". */
export function fittedValues(params: readonly WsParamResult[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of params) if (!p.derived && Number.isFinite(p.value)) out[p.name] = p.value;
  return out;
}
