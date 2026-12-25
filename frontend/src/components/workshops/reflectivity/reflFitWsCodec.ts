// Reflectivity fit record, version 2: the stored form of the workspace model
// (lib/reflWsModel.ts `WsModel`) a fit with several samples or constraints ran
// from. Read-side validation only (the write side is the shared `encodeStored`).
// A record that fails here is skipped like any malformed record.

import type { SampleId, WsConstraint, WsLayer, WsMixture, WsModel, WsMoment, WsParam, WsRepeat, WsSample } from "../../../lib/reflWsModel";
import { spanOf } from "../../../lib/reflWsRepeat";
import type { SplineMethod } from "../../../lib/api/reflectivity";
import { Bad, index, isObj, list, need, needNullable, num, numOrNull, oneOf, str } from "./reflFitCodec";
import { keepDomainTies, openDomain } from "./reflFitDomainOpen";
import { SPLINE_METHODS } from "./reflGraded";

const SAMPLE_IDS: readonly SampleId[] = ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"];
const FIELDS = ["thickness", "sld", "isld", "roughness", "msld", "mangle", "dead_above", "dead_below"] as const;
const nums = (v: unknown): number[] => list(v, (x) => need(num(x), "number"));

function param(v: unknown): WsParam {
  if (!isObj(v)) throw new Bad("param");
  return { value: need(num(v.value), "value"), vary: v.vary === true, min: numOrNull(v.min) ?? null, max: numOrNull(v.max) ?? null };
}

/** A stored factor and angle (a domain written since they exist); absent or malformed: null. */
function moment(v: unknown): WsMoment | null {
  if (!isObj(v)) return null;
  return { scale: param(v.scale), angle: param(v.angle) };
}

/** A remembered value the fit never reads: one that cannot be read is dropped, not the whole fit. */
function optional<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch (e) {
    if (e instanceof Bad) return undefined;
    throw e;
  }
}

/** Values per data set and field (`perSample`, and `kept`, what a data set had before it shared another's). */
function sampleCells(v: unknown): WsLayer["perSample"] {
  if (!isObj(v)) throw new Bad("perSample");
  const out: WsLayer["perSample"] = {};
  for (const [sid, cells] of Object.entries(v)) {
    const id = oneOf<SampleId>(sid, SAMPLE_IDS);
    if (!isObj(cells)) throw new Bad("cells");
    out[id] = paramCells(cells, FIELDS);
  }
  return out;
}

/** The named cells that are there. */
function paramCells<K extends string>(v: Record<string, unknown>, keys: readonly K[]): Partial<Record<K, WsParam>> {
  return Object.fromEntries(keys.filter((k) => v[k] !== undefined).map((k) => [k, param(v[k])])) as Partial<Record<K, WsParam>>;
}

function layer(v: unknown): WsLayer {
  if (!isObj(v)) throw new Bad("layer");
  const perSample: WsLayer["perSample"] = v.perSample === undefined ? {} : sampleCells(v.perSample);
  const out: WsLayer = {
    id: need(str(v.id), "id"),
    name: str(v.name) ?? "",
    preset: str(v.preset) ?? "",
    thickness: param(v.thickness),
    sld: param(v.sld),
    isld: param(v.isld),
    roughness: param(v.roughness),
    msld: param(v.msld),
    // A record from before the angle existed has none: a fixed 0, the collinear model.
    mangle: v.mangle === undefined ? { value: 0, vary: false, min: null, max: null } : param(v.mangle),
    perSample,
  };
  for (const f of ["dead_above", "dead_below"] as const) if (v[f] !== undefined) out[f] = param(v[f]);
  if (v.graded !== undefined) {
    const g = v.graded;
    if (!isObj(g)) throw new Bad("graded");
    out.graded = {
      knots: nums(g.knots),
      method: oneOf<SplineMethod>(g.method, SPLINE_METHODS),
      ...(g.isld !== undefined ? { isld: nums(g.isld) } : {}),
      ...(g.positions !== undefined ? { positions: nums(g.positions) } : {}),
    };
  }
  if (v.knotSettings !== undefined) {
    if (!isObj(v.knotSettings)) throw new Bad("knotSettings");
    out.knotSettings = Object.fromEntries(
      Object.entries(v.knotSettings).map(([k, s]) => {
        if (!isObj(s)) throw new Bad("knot");
        const min = num(s.min);
        const max = num(s.max);
        return [k, { ...(typeof s.vary === "boolean" ? { vary: s.vary } : {}), ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) }];
      }),
    );
  }
  const kept = v.kept === undefined ? undefined : optional(() => sampleCells(v.kept));
  if (kept) out.kept = kept;
  if (v.sldPending === true) out.sldPending = true;
  if (v.sldProbe === "xray" || v.sldProbe === "neutron") out.sldProbe = v.sldProbe;
  return out;
}

function constraint(v: unknown): WsConstraint {
  if (!isObj(v)) throw new Bad("constraint");
  return { id: need(str(v.id), "id"), target: need(str(v.target), "target"), expr: need(str(v.expr), "expr") };
}

/** The stored repeat groups of one stack; a group that does not match consecutive rows of it fails the record. */
function repeatGroups(v: unknown, layers: WsLayer[]): WsRepeat[] | undefined {
  if (v === undefined) return undefined;
  const groups = list(v, (g): WsRepeat => {
    if (!isObj(g)) throw new Bad("repeat");
    const count = index(g.count);
    if (count == null || count < 1 || count > 500) throw new Bad("repeat count");
    const out: WsRepeat = { id: need(str(g.id), "id"), layerIds: list(g.layerIds, (x) => need(str(x), "layer id")), count };
    if (g.topRoughness !== undefined) out.topRoughness = param(g.topRoughness);
    if (g.drift !== undefined) {
      if (!isObj(g.drift) || typeof g.drift.on !== "boolean") throw new Bad("repeat drift");
      out.drift = { on: g.drift.on, thickness: param(g.drift.thickness), roughness: param(g.drift.roughness) };
    }
    if (!spanOf(layers, out)) throw new Bad("repeat layers");
    return out;
  });
  return groups.length ? groups : undefined;
}

const MIX_KEYS = ["fraction", "moment_scale", "moment_angle"] as const;
const SET_KEYS = ["scale", "background", "theta_offset", "sample_broadening"] as const;

/** What a domain remembers of its other mode: values and constraints set aside (never read by a fit, so what cannot be read is dropped). */
function remembered(v: Record<string, unknown>): Pick<WsMixture, "ownKept" | "aside"> {
  const { ownKept: k, aside: a } = v;
  const kept = isObj(k) ? optional(() => Object.fromEntries(Object.entries(k).map(([id, c]) => [id, isObj(c) ? { ...paramCells(c, ["msld", "mangle"] as const), ...(num(c.from) !== undefined ? { from: num(c.from) as number } : {}) } : bad()]))) : undefined;
  const aside = isObj(a) ? optional(() => ({ layers: list(a.layers, (x) => need(str(x), "layer id")), constraints: list(a.constraints, constraint) })) : undefined;
  return { ...(kept ? { ownKept: kept } : {}), ...(aside ? { aside } : {}) };
}

const bad = (): never => {
  throw new Bad("kept");
};

/** A domain with its own magnetic profile. */
function ownFields(v: Record<string, unknown>, stored: WsMoment | null): Pick<WsMixture, "own" | "from" | "turned" | "moment" | "ownKept" | "aside"> {
  const f = v.from;
  const from = isObj(f) ? { from: Object.fromEntries(Object.entries(f).map(([id, x]) => [id, need(num(x), "from")])) } : {};
  return { own: list(v.own, (x) => need(str(x), "layer id")), ...from, ...(v.turned !== undefined ? { turned: list(v.turned, (x) => need(str(x), "layer id")) } : {}), ...(stored ? { moment: stored } : {}), ...remembered(v) };
}

/** The stored model, or throws `Bad`. */
export function decodeWsModel(v: unknown): WsModel {
  if (!isObj(v) || v.engine !== "collinear") throw new Bad("ws model");
  const layers = list(v.layers, layer);
  const samples = list(v.samples, (s) => {
    if (!isObj(s)) throw new Bad("sample");
    const own = (k: "scale" | "background" | "thetaOffset" | "broadening"): Partial<Pick<WsSample, typeof k>> => (s[k] === undefined ? {} : { [k]: param(s[k]) });
    const div = num(s.divergence);
    return {
      id: oneOf<SampleId>(s.id, SAMPLE_IDS),
      label: str(s.label) ?? "",
      ...own("scale"),
      ...own("background"),
      ...own("thetaOffset"),
      ...own("broadening"),
      ...(div !== undefined && div >= 0 ? { divergence: div } : {}),
      ...(isObj(s.mix) ? { mix: paramCells(s.mix, MIX_KEYS) } : {}),
      ...(isObj(s.mixKept) ? { mixKept: optional(() => paramCells(s.mixKept as Record<string, unknown>, MIX_KEYS)) } : {}),
      ...(isObj(s.kept) ? { kept: optional(() => paramCells(s.kept as Record<string, unknown>, SET_KEYS)) } : {}),
    };
  });
  if (layers.length < 2 || samples.length === 0 || samples[0].id !== "S1") throw new Bad("ws shape");
  const g = v.globals;
  if (!isObj(g)) throw new Bad("globals");
  const out: WsModel = {
    engine: "collinear",
    radiation: oneOf(v.radiation, ["xray", "neutron"] as const),
    layers,
    samples,
    data: list(v.data, (d) => {
      if (!isObj(d) || !isObj(d.channel)) throw new Bad("data");
      const c = d.channel;
      return {
        sample: oneOf<SampleId>(d.sample, SAMPLE_IDS),
        channel: {
          datasetId: need(str(c.datasetId), "datasetId"),
          rCol: need(index(c.rCol), "rCol"),
          drCol: needNullable(index(c.drCol), "drCol"),
          dqCol: needNullable(index(c.dqCol), "dqCol"),
          dqIsFwhm: c.dqIsFwhm === true,
          spin: oneOf(c.spin, ["none", "+", "-", "+-", "-+"] as const),
          ...(numOrNull(c.qMin) != null ? { qMin: numOrNull(c.qMin) } : {}),
          ...(numOrNull(c.qMax) != null ? { qMax: numOrNull(c.qMax) } : {}),
        },
        ...(d.off === true ? { off: true as const } : {}),
      };
    }),
    constraints: list(v.constraints, constraint),
    globals: {
      scale: param(g.scale),
      background: param(g.background),
      ...(g.thetaOffset !== undefined ? { thetaOffset: param(g.thetaOffset) } : {}),
      ...(g.broadening !== undefined ? { broadening: param(g.broadening) } : {}),
    },
  };
  if (v.mixture !== undefined) {
    if (!isObj(v.mixture)) throw new Bad("mixture");
    const second = list(v.mixture.layers, layer);
    const repeats = repeatGroups(v.mixture.repeats, second);
    const base = { layers: second, fraction: param(v.mixture.fraction), ...(repeats ? { repeats } : {}) };
    if (Array.isArray(v.mixture.own)) {
      out.mixture = { ...base, ...ownFields(v.mixture, moment(v.mixture.moment)) };
    } else if (v.mixture.domain === true) {
      const opened = openDomain(base, moment(v.mixture.moment));
      out.mixture = { ...opened.mixture, ...(opened.ordinary ? {} : remembered(v.mixture)) };
      if (opened.ordinary) out.constraints = keepDomainTies(out.constraints);
    } else {
      out.mixture = { ...base, ...(typeof v.mixture.note === "string" ? { note: v.mixture.note } : {}) };
    }
    if (typeof v.mixture.note === "string" && out.mixture.note === undefined) out.mixture = { ...out.mixture, note: v.mixture.note };
  }
  const repeats = repeatGroups(v.repeats, layers);
  if (repeats) out.repeats = repeats;
  return out;
}
