// Reflectometry workspace: compile a WsModel to what the fit request needs.
//
//   compile(model) -> { params, channels, graded, layers, problems }
//
// `params` are the request's `parameters` with positional wire names
// (`L{i}.{field}`, `L{i}.knot{j}.sld`, `scale`, `background`, `B.L{i}.{field}`,
// `mix.fraction`, and `S{k}.L{i}.{field}` for a per-sample value that differs;
// only overridden cells are sent, the rest follow the primary on the server).
// For a one-sample model without constraints the rows are exactly what the
// parameter table of the layer-model panel sends (reflFitModel.buildParamRows
// -> toRequestParams); reflWsCompile.test.ts proves that on real seeds.
//
// `channels` say which stack each measured curve fits; the caller builds the
// wire channel from the data (reflFitRunPrep) and adds `stack` with
// `attachStacks`. `problems` is a list of plain sentences; when it is not
// empty the model must not be run.

import type { ReflLayer } from "../../../lib/api/reflectivity";
import { ownMixRows } from "./reflWsMixRows";
import { isMixSetWire } from "../../../lib/reflWsMixSets";
import { DEAD_FIELDS } from "../../../lib/reflWsDead";
import type { DeadField, LayerField, SampleId, SetField, WsChannelBinding, WsLayer, WsModel, WsParam } from "../../../lib/reflWsModel";
import { activeModel } from "../../../lib/reflWsActive";
import { holdUnread, promoteGroupHeirs, rerootOffTies } from "./reflWsOffTies";
import { channelNames, globalSetRows, isSetWire, ownSetRows, usesInstrument } from "./reflWsSetValues";
import { defaultBounds, knotName, layerFields, paramName, type GlobalField } from "../reflectivity/reflFitModel";
import { gradedSlices, type GradedFitSpec } from "../reflectivity/reflGraded";
import { evaluateSystem, exprNames, exprProblem } from "./reflWsConstraints";
import { layerAlias } from "./reflWsLayerOps";
import { domainProblem, isDomainTie } from "../../../lib/reflWsDomain";
import { angleProblems, showsAngle } from "./reflWsAngle";
import { isGroupTie } from "./reflWsSharing";
import { compileRepeats, type WireRepeat } from "./reflWsRepeatCompile";

/** One request parameter. `min`/`max` are null on a derived row. */
export interface WireParam {
  name: string;
  value: number;
  vary: boolean;
  min: number | null;
  max: number | null;
  tie: string | null;
  expr?: string;
}

export interface CompiledChannel {
  binding: WsChannelBinding;
  /** The sample's stack on the wire; null = the primary. */
  stack: SampleId | null;
  /** The names of the data set's OWN scale, background, angle offset and broadening (absent: the default names). */
  names?: Partial<Record<SetField, string>>;
  /** The beam's angular divergence of this data set (degrees, FWHM), when the data set states one. */
  divergence?: number;
  /** The channel uses an angle offset or a sample broadening, so the server needs its wavelength. */
  instrument?: true;
}

export interface Compiled {
  params: WireParam[];
  channels: CompiledChannel[];
  graded: GradedFitSpec[];
  /** The repeat groups, positions in the listed layers (the request's `repeats`). */
  repeats: WireRepeat[];
  /** The primary sample's [thickness, sld, isld, roughness] rows. */
  layers: ReflLayer[];
  problems: string[];
}

/** Add `stack` to the wire channels of the non-primary samples (the primary's channel is left as it was). */
export function attachStacks<T extends object>(built: T[], channels: CompiledChannel[]): (T & { stack?: SampleId })[] {
  return built.map((c, i) => (channels[i]?.stack ? { ...c, stack: channels[i].stack as SampleId } : c));
}

const TIED_FIELDS = ["thickness", "sld", "isld", "roughness", "msld"] as const;
const FIELDS = "thickness|sld|isld|roughness|msld|mangle|dead_above|dead_below";
const WIRE = new RegExp(`^(?:(S[1-8])\\.)?L\\d+\\.(?:${FIELDS}|knot\\d+\\.(?:sld|isld))$`);
const FRIENDLY = new RegExp(`^([A-Za-z_][A-Za-z0-9_]*)\\.((?:${FIELDS})|knot\\d+\\.(?:sld|isld))$`);
const GLOBAL_NAMES = new Set(["scale", "background", "theta_offset", "sample_broadening", "mix.fraction", "mix.moment_scale", "mix.moment_angle"]);

/** A name as written in a constraint -> its wire name, or an error sentence.
 *  A name this cannot place (it may simply be unknown) comes back unchanged. */
export function resolveWireName(model: WsModel, text: string): { wire: string } | { error: string } {
  const m = /^(.*?)(?:\[@(S[1-8])\])?$/.exec(text) as RegExpExecArray;
  const base = m[1];
  const sample = (m[2] ?? null) as SampleId | null;
  if (sample && !model.samples.some((s) => s.id === sample)) return { error: `${text}: sample ${sample} does not exist` };
  const prefix = (id: SampleId | null): string => (id && id !== "S1" ? `${id}.` : "");
  if (isSetWire(base)) return sample ? { error: `${text}: the sample is named twice` } : { wire: base };
  if (GLOBAL_NAMES.has(base) || isMixSetWire(base) || base.startsWith("B.")) {
    return sample ? { error: `${text}: only a layer value can be set per sample` } : { wire: base };
  }
  const wire = WIRE.exec(base);
  if (wire) {
    if (sample && wire[1]) return { error: `${text}: the sample is named twice` };
    return { wire: wire[1] ? base : `${prefix(sample)}${base}` };
  }
  const friendly = FRIENDLY.exec(base);
  if (!friendly) return { wire: base };
  const hits = model.layers.flatMap((l, i) => (layerAlias(l.name) === friendly[1] ? [i] : []));
  if (hits.length === 0) return { error: `${text}: no layer is called "${friendly[1]}"` };
  if (hits.length > 1) {
    return {
      error: `"${friendly[1]}" is the name of layers ${hits.join(" and ")}. Rename one of them, or write L${hits[0]}.${friendly[2]}.`,
    };
  }
  return { wire: `${prefix(sample)}L${hits[0]}.${friendly[2]}` };
}

/** A drift's request row: free bounds default to +-50 % of the mean period (thickness) and, for the roughness, to what
 *  the group's smoothest layer can take without a period going below zero (at least +-2 Å). */
function driftRow(name: string, kind: "thickness" | "roughness", p: WsParam, room: number): WireParam {
  const half = kind === "thickness" ? 0.5 : Math.max(2, room);
  const [lo, hi] = [-half, half];
  return { name, value: p.value, vary: p.vary, min: p.min ?? Math.min(lo, p.value), max: p.max ?? Math.max(hi, p.value), tie: null };
}

/** The dead layers a film layer declares (a field nobody gave a value is not in the request: a declared 0 is not the same layer). */
const deadDeclared = (cells: Partial<Record<LayerField, WsParam>>, i: number, n: number, withMsld: boolean): DeadField[] =>
  withMsld && i > 0 && i < n - 1 ? DEAD_FIELDS.filter((f) => cells[f] !== undefined) : [];

function row(name: string, field: LayerField | GlobalField, p: WsParam): WireParam {
  if (field === "dead_above" || field === "dead_below") return { name, value: p.value, vary: p.vary, min: p.min ?? 0, max: p.max ?? Math.max(100, 2 * p.value), tie: null };
  const [lo, hi] = defaultBounds(field, p.value);
  return { name, value: p.value, vary: p.vary, min: p.min ?? lo, max: p.max ?? hi, tie: null };
}

const isFilm = (i: number, n: number): boolean => i > 0 && i < n - 1;
const gradedOf = (l: WsLayer, i: number, n: number) => (isFilm(i, n) ? l.graded : undefined);

/** Every wire name the model's own rows define (before constraints). */
function baseRows(model: WsModel, withMsld: boolean, withAngle: boolean): WireParam[] {
  const rows: WireParam[] = [];
  const n = model.layers.length;
  model.layers.forEach((l, i) => {
    const g = gradedOf(l, i, n);
    for (const f of layerFields(i, n, withMsld, g != null, withAngle)) {
      rows.push(row(paramName(i, f), f, l[f] as WsParam));
      if (f !== "thickness" || !g) continue;
      const knot = (j: number, v: number, field: "sld" | "isld"): WireParam => {
        const s = l.knotSettings?.[`${field}${j}`];
        return row(knotName(i, j, field), field, { value: v, vary: s?.vary ?? false, min: s?.min ?? null, max: s?.max ?? null });
      };
      g.knots.forEach((k, j) => rows.push(knot(j, k, "sld")));
      g.isld?.forEach((k, j) => rows.push(knot(j, k, "isld")));
    }
  });
  model.layers.forEach((l, i) => {
    for (const f of deadDeclared(l, i, n, withMsld)) rows.push(row(`L${i}.${f}`, f, l[f] as WsParam));
  });
  rows.push(row("scale", "scale", model.globals.scale));
  rows.push(row("background", "background", model.globals.background));
  rows.push(...globalSetRows(model));
  const repeats = compileRepeats(model);
  for (const t of repeats.tops.filter((x) => !x.name.startsWith("B."))) rows.push(row(t.name, "roughness", t.param));
  for (const t of repeats.drifts.filter((x) => !x.name.startsWith("B."))) rows.push(driftRow(t.name, t.kind, t.param, t.room));
  if (model.mixture) {
    const second = model.mixture.layers;
    const moment = model.mixture.domain ? model.mixture.moment : undefined;
    // A domain has one angle for all its layers (`mix.moment_angle`): no angle row of its own per layer.
    second.forEach((l, i) => {
      for (const f of layerFields(i, second.length, withMsld, false, withAngle && !moment)) rows.push(row(`B.${paramName(i, f)}`, f, l[f]));
      for (const f of deadDeclared(l, i, second.length, withMsld)) rows.push(row(`B.L${i}.${f}`, f, l[f] as WsParam));
    });
    const fr = model.mixture.fraction;
    rows.push({ name: "mix.fraction", value: fr.value, vary: fr.vary, min: fr.min ?? 0, max: fr.max ?? 1, tie: null });
    // Without a polarised channel there is no magnetic SLD to scale or turn: nothing is sent.
    if (moment && withMsld) {
      rows.push({ name: "mix.moment_scale", value: moment.scale.value, vary: moment.scale.vary, min: moment.scale.min ?? -1, max: moment.scale.max ?? 1, tie: null });
      rows.push({ name: "mix.moment_angle", value: moment.angle.value, vary: moment.angle.vary, min: moment.angle.min ?? 0, max: moment.angle.max ?? 90, tie: null });
    }
    for (const t of repeats.tops.filter((x) => x.name.startsWith("B."))) rows.push(row(t.name, "roughness", t.param));
    for (const t of repeats.drifts.filter((x) => x.name.startsWith("B."))) rows.push(driftRow(t.name, t.kind, t.param, t.room));
  }
  return rows;
}

function sampleRows(model: WsModel, withMsld: boolean, withAngle: boolean): WireParam[] {
  const rows: WireParam[] = [];
  const n = model.layers.length;
  const used = new Set(model.data.map((d) => d.sample));
  rows.push(...ownSetRows(model, used));
  rows.push(...ownMixRows(model, used, withMsld));
  for (const s of model.samples) {
    if (s.id === "S1" || !used.has(s.id)) continue;
    model.layers.forEach((l, i) => {
      const cells = l.perSample[s.id];
      if (!cells) return;
      for (const f of layerFields(i, n, withMsld, gradedOf(l, i, n) != null, withAngle)) {
        const p = cells[f];
        if (p) rows.push(row(`${s.id}.${paramName(i, f)}`, f, p));
      }
      for (const f of deadDeclared(cells, i, n, withMsld)) rows.push(row(`${s.id}.L${i}.${f}`, f, cells[f] as WsParam));
      // A magnetic domain is the same layers: a data set's own value of the first stack is its copy's too.
      if (model.mixture?.domain) {
        for (const f of [...TIED_FIELDS, ...DEAD_FIELDS] as LayerField[]) {
          if (cells[f] && rows.some((r) => r.name === `${s.id}.L${i}.${f}`)) rows.push({ ...row(`${s.id}.B.L${i}.${f}`, f, { ...(cells[f] as WsParam), vary: false }), tie: `${s.id}.L${i}.${f}` });
        }
      }
    });
  }
  return rows;
}

/** The parameter names a constraint may target: the rows above, plus any
 *  cell of a sample (a derived value need not be overridden first). */
function cellField(name: string): LayerField | null {
  const m = new RegExp(`^S[2-8]\\.L\\d+\\.(${FIELDS})$`).exec(name);
  return m ? (m[1] as LayerField) : null;
}

function applyConstraints(model: WsModel, rows: WireParam[], problems: string[]): void {
  if (model.constraints.length === 0) return;
  const byName = new Map(rows.map((r) => [r.name, r]));
  const system: Record<string, string> = {};
  const ties: [WireParam, string][] = [];
  const fresh: WireParam[] = [];
  const n = model.layers.length;
  for (const c of model.constraints) {
    // A tie of the domain copy to a field the request carries for neither stack (no polarised channel, so no msld) is not an
    // error. Carried for only one of them, it falls through and is refused: the two stacks would not be the same layers.
    if ((isDomainTie(c) || isGroupTie(c)) && !byName.has(c.target) && !byName.has(c.expr)) continue;
    const t = resolveWireName(model, c.target.trim());
    if ("error" in t) {
      problems.push(t.error);
      continue;
    }
    const target = t.wire;
    if (target in system || ties.some(([r]) => r.name === target)) {
      problems.push(`${c.target} is set by two constraints`);
      continue;
    }
    const bad = exprProblem(c.expr);
    if (bad) {
      problems.push(`${c.target}: ${bad}`);
      continue;
    }
    const found = exprNames(c.expr);
    if (!Array.isArray(found)) {
      problems.push(`${c.target}: ${found.message}`);
      continue;
    }
    let text = c.expr;
    let broken = false;
    for (const span of [...found].reverse()) {
      const r = resolveWireName(model, span.name);
      if ("error" in r) {
        problems.push(`${c.target}: ${r.error}`);
        broken = true;
        break;
      }
      text = text.slice(0, span.start) + r.wire + text.slice(span.end);
    }
    if (broken) continue;
    let existing = byName.get(target);
    if (!existing) {
      const field = cellField(target);
      const m = /^(S[2-8])\.L(\d+)\./.exec(target);
      const layer = m ? model.layers[Number(m[2])] : undefined;
      const sampleOk = m ? model.samples.some((s) => s.id === m[1]) : false;
      const allowed = [...layerFields(Number(m?.[2]), n, true, gradedOf(layer ?? ({} as WsLayer), Number(m?.[2]), n) != null, true), ...DEAD_FIELDS] as LayerField[];
      if (!field || !layer || !sampleOk || !allowed.includes(field) || layer[field] === undefined && !DEAD_FIELDS.includes(field as DeadField)) {
        problems.push(`${c.target} is not a value of this model`);
        continue;
      }
      existing = row(target, field, layer[field] ?? { value: 0, vary: false, min: null, max: null });
      fresh.push(existing);
      byName.set(target, existing);
    }
    const bare = /^[A-Za-z_][A-Za-z0-9_.]*$/.test(text.trim()) ? text.trim() : null;
    if (bare && bare !== target && byName.has(bare) && !(bare in system)) ties.push([existing, bare]);
    else system[target] = text;
  }
  rows.push(...fresh);
  for (const [r, to] of ties) r.tie = to;
  if (Object.keys(system).length === 0) return;
  // Values for names that are not rows: a sample cell not overridden follows the primary.
  const vars = new Map<string, number>();
  for (const r of rows) if (!(r.name in system)) vars.set(r.name, r.value);
  for (const text of Object.values(system)) {
    for (const span of (exprNames(text) as { name: string }[]) ?? []) {
      const cell = /^S[2-8]\.(L\d+\..+)$/.exec(span.name);
      const own = cell ? byName.get(cell[1]) : undefined;
      if (cell && own && !vars.has(span.name) && !(span.name in system)) vars.set(span.name, own.value);
    }
  }
  const result = evaluateSystem(system, vars);
  if (!result.ok) {
    problems.push(result.target ? `${result.target}: ${result.message}` : result.message);
    return;
  }
  for (const [target, expr] of Object.entries(system)) {
    const r = byName.get(target) as WireParam;
    Object.assign(r, { value: result.values[target], vary: false, min: null, max: null, tie: null, expr });
  }
}

function modelProblems(model: WsModel): string[] {
  const out: string[] = compileRepeats(model).problems;
  const ids = new Set(model.samples.map((s) => s.id));
  for (const d of model.data) if (!ids.has(d.sample)) out.push(`a data set is assigned to sample ${d.sample}, which does not exist`);
  const several = model.data.some((d) => d.sample !== "S1");
  if (model.mixture?.layers.some((l) => l.graded)) out.push("The second stack takes flat layers only: a graded layer cannot be in it.");
  const domain = domainProblem(model);
  if (domain) out.push(domain);
  const n = model.layers.length;
  if (several && model.layers.some((l, i) => gradedOf(l, i, n))) {
    out.push("A graded layer can only be used with the first sample.");
  }
  const pending = model.layers.flatMap((l, i) => (l.sldPending ? [i] : []));
  if (pending.length) out.push(`SLD not set for layer ${pending.join(", ")}: pick a material.`);
  const stale = model.layers.findIndex((l) => l.sldProbe != null && l.sldProbe !== model.radiation);
  if (stale >= 0) out.push(`Layer ${stale} SLD was computed for ${model.layers[stale].sldProbe}: switch radiation back or pick a material.`);
  return out;
}

export function compile(whole: WsModel): Compiled {
  // A cross section that is switched off is not in the request, in its parameters or in the problems.
  const base = activeModel(whole);
  const rerooted = base === whole ? null : rerootOffTies(whole, base, resolveWireName);
  const model = rerooted ? promoteGroupHeirs(whole, { ...base, constraints: rerooted.constraints }) : base;
  const withMsld = model.data.some((d) => d.channel.spin !== "none");
  const withAngle = showsAngle(model);
  const problems = [...(rerooted?.problems ?? []), ...modelProblems(model)];
  const params = [...baseRows(model, withMsld, withAngle), ...sampleRows(model, withMsld, withAngle)];
  applyConstraints(model, params, problems);
  // A second-stack row tied to another SECOND-stack row shows its target's value (the server uses the target's), as the panel always did.
  const byName = new Map(params.filter((r) => r.name.startsWith("B.")).map((r) => [r.name, r]));
  for (const r of params) {
    if (!r.name.startsWith("B.") || !r.tie) continue;
    let t = r;
    for (let k = 0; t.tie && k < 20; k++) t = byName.get(t.tie) ?? t;
    r.value = t.value;
  }
  const n = model.layers.length;
  if (problems.length === 0) problems.push(...angleProblems(model, params));
  if (model.data.length === 0 && whole.data.length > 0) problems.push("Every cross section is switched off: switch one on to fit.");
  const graded = model.layers.flatMap((l, i): GradedFitSpec[] => {
    const g = gradedOf(l, i, n);
    if (!g) return [];
    const spec: GradedFitSpec = { layer: i, method: g.method, slices: gradedSlices(l.thickness.value) };
    return [g.positions ? { ...spec, positions: g.positions } : spec];
  });
  return {
    params: rerooted ? holdUnread(model, params) : params,
    channels: model.data.map((d): CompiledChannel => {
      const names = channelNames(model, d.sample);
      const divergence = model.samples.find((x) => x.id === d.sample)?.divergence;
      return {
        binding: d.channel,
        stack: d.sample === "S1" ? null : d.sample,
        ...(Object.keys(names).length ? { names } : {}),
        ...(divergence !== undefined ? { divergence } : {}),
        ...(usesInstrument(model, d.sample) ? { instrument: true as const } : {}),
      };
    }),
    graded,
    repeats: compileRepeats(model).repeats,
    layers: model.layers.map((l): ReflLayer => [l.thickness.value, l.sld.value, l.isld.value, l.roughness.value]),
    problems,
  };
}

/** Every row the model defines before constraints, by wire name (a tied row's own value, not its target's). */
export function wireValues(whole: WsModel): Map<string, number> {
  const model = activeModel(whole);
  const withMsld = model.data.some((d) => d.channel.spin !== "none");
  const withAngle = showsAngle(model);
  return new Map([...baseRows(model, withMsld, withAngle), ...sampleRows(model, withMsld, withAngle)].map((r) => [r.name, r.value]));
}

/** Every wire name a model defines (rows before constraints), for filtering ties to names that exist. */
export function wireNames(model: WsModel): Set<string> {
  return new Set(wireValues(model).keys());
}
