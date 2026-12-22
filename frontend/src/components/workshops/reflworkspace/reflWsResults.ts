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
import { stderrOf, type ErrorConvention } from "../../../lib/reflErrors";
import { roundToError, sigFigs, timesTen } from "../../../lib/fitValueFormat";
import type { LayerField } from "../../../lib/reflWsModel";
import type { SavedPosterior } from "../reflectivity/reflPosterior";
import { friendlyByNames } from "./modelPaneView";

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
  /** Which standard errors are shown: scaled by the reduced chi-squared (default) or as refl1d reports them. */
  errors?: ErrorConvention;
  /** Layer ids by position: `layerIds[i]` is the layer whose wire name is `L{i}`. */
  layerIds: readonly string[];
  /** Layer names by position, for readable row labels. */
  layerNames?: readonly string[];
  /** The second stack's layer names by position (a mixture): its parameters are named `B.L{i}.field`. */
  secondLayerNames?: readonly string[];
  samples?: readonly { id: string; label: string }[];
  posterior?: SavedPosterior | null;
  stale?: boolean;
  /** How the model repeats layers, as one sentence ("Ni, Ti repeated 20 times"), or absent. */
  repeatsText?: string;
  /** The repeat counts alone ("×20"), for the one-line summary. */
  repeatCounts?: string;
  /** The second stack is a magnetic domain of the first: the values it only copies (its ties) are not listed. */
  domain?: boolean;
}

const FIELDS: readonly LayerField[] = ["thickness", "sld", "isld", "roughness", "msld", "mangle", "dead_above", "dead_below"];
const FIELD_WORD: Record<string, string> = { thickness: "thickness", sld: "SLD", isld: "absorption", roughness: "roughness", msld: "magnetic SLD", mangle: "angle", dead_above: "dead layer above", dead_below: "dead layer below" };
const FIELD_UNIT: Record<string, string> = { thickness: "Å", roughness: "Å", mangle: "°", moment_angle: "°", dead_above: "Å", dead_below: "Å", theta_offset: "°", sample_broadening: "°" };
/** A data set's own scale, background and instrument values, as the results name them. */
const SET_WORD: Record<string, string> = { scale: "scale", background: "background", theta_offset: "angle offset", sample_broadening: "sample broadening" };
const SET_NAME = /^(?:(S[2-8])\.)?(scale|background|theta_offset|sample_broadening)$/;
/** The second domain's two numbers, as the results name them. */
const MOMENT_LABEL: Record<string, string> = { moment_scale: "Second domain moment", moment_angle: "Second domain angle" };
/** SLD-type fields are shown in 10⁻⁶ Å⁻², like the model table. */
const SLD_FIELDS = new Set(["sld", "isld", "msld"]);
export const SLD_UNIT = `${timesTen(-6).slice(1)} Å⁻²`;
const DASH = "–";

/** "value" and "± error" for one fitted parameter: the error to 2 significant figures (1 above 3.54), the value to the
 *  same decimal place (lib/fitValueFormat roundToError). No usable error: the value alone and "–". */
export function formatFitted(name: string, value: number, stderr: number | null, derived: boolean): { valueText: string; errorText: string; unit: string } {
  const field = parseResultName(name).field;
  const sld = SLD_FIELDS.has(field);
  const percent = DRIFT_NAME.exec(name)?.[3] === "thickness";
  const k = sld ? 1e6 : percent ? 100 : 1;
  const unit = sld ? SLD_UNIT : percent ? "%" : DRIFT_NAME.test(name) || TOP_NAME.test(name) ? "Å" : (FIELD_UNIT[field] ?? "");
  const v = value * k;
  const plainValue = sigFigs(v, 5);
  if (derived) return { valueText: plainValue, errorText: "derived", unit };
  if (stderr == null || !Number.isFinite(stderr) || stderr <= 0) return { valueText: plainValue, errorText: DASH, unit };
  const r = roundToError(v, stderr * k);
  if (!r) return { valueText: plainValue, errorText: `± ${sigFigs(stderr * k, 2)}`, unit };
  return { valueText: r.mag === 0 ? r.value : `${r.value}e${r.mag}`, errorText: `± ${r.mag === 0 ? r.error : `${r.error}e${r.mag}`}`, unit };
}
const NAME = /^(?:(S[1-8]|B)\.)?L(\d+)\.(.+)$/;
/** A repeat group's own top roughness, `repeat1.top_roughness`. */
const TOP_NAME = /^(B\.)?repeat(\d+)\.top_roughness$/;
/** A repeat group's drift: `repeat1.thickness_drift` (`B.repeat1...` for the second stack). */
const DRIFT_NAME = /^(B\.)?repeat(\d+)\.(thickness|roughness)_drift$/;

export const SHARED = "shared";
/** The group of the second stack of a mixture (its parameters are `B.L{i}.field`). */
export const SECOND_STACK = "B";
const OTHER = "other";

interface Parsed {
  group: string;
  layer: number | null;
  field: string;
}

export function parseResultName(name: string): Parsed {
  const m = NAME.exec(name);
  if (m) return { group: m[1] ?? "S1", layer: Number(m[2]), field: m[3] };
  const own = SET_NAME.exec(name);
  if (own) return { group: own[1] ?? SHARED, layer: null, field: own[2] };
  if (name === "mix.fraction") return { group: SECOND_STACK, layer: null, field: "share" };
  if (name === "mix.moment_scale" || name === "mix.moment_angle") return { group: SECOND_STACK, layer: null, field: name.slice(4) };
  const drift = DRIFT_NAME.exec(name);
  if (drift) return { group: drift[1] ? SECOND_STACK : SHARED, layer: null, field: `${drift[3]}_drift` };
  const top = TOP_NAME.exec(name);
  if (top) return { group: top[1] ? SECOND_STACK : SHARED, layer: null, field: "top_roughness" };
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

/** A fitted parameter's name in the layer names the model table shows: "Nickel thickness" for `L1.thickness`, the same for
 *  a second-stack `B.L1.thickness` under the group "Second stack" (prefix "Stack 2 "), "S2 Nickel thickness" with the sample
 *  prefix. The mixture's share is "share" of the second stack; another name that is no layer field (scale) is its own label. The wire name stays the tooltip's. */
export function friendlyParam(name: string, ctx: Pick<ResultsContext, "layerNames" | "secondLayerNames"> & { samples?: ResultsContext["samples"] }): { label: string; group: string; prefix: string } {
  const at = parseResultName(name);
  if (MOMENT_LABEL[at.field] && at.group === SECOND_STACK && at.layer == null) return { label: MOMENT_LABEL[at.field], group: at.group, prefix: "" };
  const drift = DRIFT_NAME.exec(name);
  if (drift) return { label: `Repeat ${drift[2]} ${drift[3]} drift`, group: at.group, prefix: drift[1] ? "Stack 2 " : "" };
  const top = TOP_NAME.exec(name);
  if (top) return { label: `Repeat ${top[2]} top roughness`, group: at.group, prefix: top[1] ? "Stack 2 " : "" };
  const m = NAME.exec(name);
  const tag = m?.[1];
  const names = tag === SECOND_STACK ? ctx.secondLayerNames : ctx.layerNames;
  const layerName = at.layer != null ? names?.[at.layer] : undefined;
  const label = at.layer != null ? `${layerName || `layer ${at.layer}`} ${FIELD_WORD[at.field] ?? at.field}` : (SET_WORD[at.field] ?? at.field);
  // A data set is named by its name, never by its number on the wire.
  const setName = (id: string): string => ctx.samples?.find((x) => x.id === id)?.label || "Data set";
  const prefix = at.group === SECOND_STACK ? "Stack 2 " : at.group !== "S1" && /^S\d$/.test(at.group) ? `${setName(at.group)} ` : "";
  return { label, group: at.group, prefix };
}

export function resultGroups(params: readonly WsParamResult[], ctx: ResultsContext): ResultGroup[] {
  const post = new Map((ctx.posterior?.parameters ?? []).map((p) => [p.name, p.rhat_flag]));
  const groups = new Map<string, ResultRow[]>();
  for (const p of shownParams(params)) {
    if (ctx.domain && p.name.startsWith("B.") && p.tie === p.name.slice(2)) continue;
    const { label, group } = friendlyParam(p.name, ctx);
    const row: ResultRow = {
      name: p.name,
      label,
      group,
      value: p.value,
      stderr: p.derived ? null : stderrOf(p, ctx.errors ?? "scaled"),
      derived: !!p.derived,
      expr: p.expr ?? null,
      tie: p.tie ? friendlyByNames(p.tie, ctx.layerNames ?? [], ctx.secondLayerNames ?? []) : null,
      ...formatFitted(p.name, p.value, stderrOf(p, ctx.errors ?? "scaled"), !!p.derived),
      flags: flagsOf(p, post),
    };
    groups.set(group, [...(groups.get(group) ?? []), row]);
  }
  const rank = (id: string): number => (id === SHARED ? 100 : id === OTHER ? 101 : id === SECOND_STACK ? 50 : Number(id.slice(1)));
  return [...groups.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]))
    .map(([id, rows]) => ({
      id,
      label: id === SHARED ? "Shared" : id === OTHER ? "Other" : id === SECOND_STACK ? "Second stack" : (ctx.samples?.find((s) => s.id === id)?.label || "Data set"),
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
    if (NAME.exec(p.name)?.[1] === SECOND_STACK) continue; // the second stack's table carries no badges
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
