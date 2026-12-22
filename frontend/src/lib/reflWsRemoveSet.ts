// Reflectometry workspace: taking a data set away without losing what the others share. Pure.
//
// A value the data sets share lives in the cells of its first member (the primary's cell for the first data set). Taking the
// leader of a group away would leave its members with a mirror and nothing to follow, and taking the FIRST data set away would
// leave the primary with no cross section. So every value is read as groups of data sets BEFORE, and written back as the same
// groups of the data sets that are left, each group led by its first remaining member and carrying the number the group had.
//
// Taking the first data set away renumbers the rest (the next one becomes S1, the primary): the screen never says S1, S2, so
// only the wire names change. Names, colours (they follow the sample number, so they shift with it) and the rows of the
// other data sets are kept.

import { dropSample } from "./reflWsLayerOps";
import { MIX_FIELDS, mixFamily } from "./reflWsMixSets";
import { setFamily } from "./reflWsSetSharing";
import { layerFamily } from "./reflWsSharing";
import { isGroupTie, readFamily, writeGroups, type Family } from "./reflWsFamily";
import type { LayerField, SampleId, SetField, WsModel, WsParam } from "./reflWsModel";

const LAYER_FIELDS: readonly LayerField[] = ["thickness", "sld", "isld", "roughness", "msld", "mangle", "dead_above", "dead_below"];
const SET_FIELDS: readonly SetField[] = ["scale", "background", "theta_offset", "sample_broadening"];

const families = (m: WsModel): Family[] => [...m.layers.flatMap((l) => LAYER_FIELDS.map((f) => layerFamily(l.id, f))), ...SET_FIELDS.map((f) => setFamily(f)), ...(m.mixture ? MIX_FIELDS.map((f) => mixFamily(f)) : [])];

/** Read one value as groups of the data sets in `keep` (in order), each with the number its group had. */
function groupsOf(m: WsModel, f: Family, keep: readonly SampleId[]): { groups: SampleId[][]; params: WsParam[] } {
  const info = readFamily(m, f);
  const order: SampleId[] = [];
  for (const s of keep) {
    const lead = info.leaders[s] ?? "S1";
    if (!order.includes(lead)) order.push(lead);
  }
  const groups = order.map((lead) => keep.filter((s) => (info.leaders[s] ?? "S1") === lead));
  return { groups, params: order.map((lead) => f.own(m, lead) ?? f.blank) };
}

const idAt = (k: number): SampleId => `S${k + 1}` as SampleId;

/** The model without data set `id` and its cross sections. The last data set cannot go. */
export function removeDataSet(m: WsModel, id: SampleId): WsModel {
  const rest = m.data.filter((d) => d.sample !== id);
  if (rest.length === 0 || !m.samples.some((x) => x.id === id)) return m;
  const keep = dataSetIdsAfter(m, id);
  const fams = families(m);
  const read = fams.map((f) => ({ f, ...groupsOf(m, f, keep) }));
  const used = (f: Family): boolean => keep.some((s) => f.own(m, s) !== undefined) || readFamily(m, f).free;
  if (id !== "S1") {
    let out = dropSample({ ...m, data: rest }, id);
    for (const { f, groups, params } of read) if (used(f)) out = write(out, f, keep, groups, params, new Map());
    return out;
  }
  // The first data set goes: the next one becomes the primary, the rest follow it in order.
  const to = new Map(keep.map((s, k) => [s, idAt(k)] as const));
  const renum = (s: SampleId): SampleId => to.get(s) ?? s;
  const samples = keep.map((s) => {
    const x = m.samples.find((y) => y.id === s) as WsModel["samples"][number];
    const { scale: _a, background: _b, thetaOffset: _c, broadening: _d, kept: _e, ...plain } = x;
    return { ...plain, id: renum(s) };
  });
  const text = (t: string): string => t.replace(/\bS([2-8])\./g, (_w, d: string) => `${to.get(`S${d}` as SampleId) ?? `S${d}`}.`);
  const mentionsGone = (t: string): boolean => [...t.matchAll(/\bS([2-8])\./g)].some((x) => !to.has(`S${x[1]}` as SampleId));
  const constraints = m.constraints.filter((c) => !isGroupTie(c) && !mentionsGone(c.target) && !mentionsGone(c.expr)).map((c) => ({ ...c, target: text(c.target), expr: text(c.expr) }));
  let out: WsModel = {
    ...m,
    samples,
    data: rest.map((d) => ({ ...d, sample: renum(d.sample) })),
    constraints,
    layers: m.layers.map((l) => ({ ...l, perSample: {}, kept: undefined })),
  };
  const newKeep = keep.map(renum);
  for (const { f, groups, params } of read) {
    if (!used(f)) continue;
    out = write(out, f, newKeep, groups.map((g) => g.map(renum)), params, new Map());
  }
  return out;
}

/** The data sets that remain: those with cross sections, in order, without `id`. */
function dataSetIdsAfter(m: WsModel, id: SampleId): SampleId[] {
  const withData = new Set(m.data.filter((d) => d.sample !== id).map((d) => d.sample));
  return m.samples.map((s) => s.id).filter((s) => withData.has(s));
}

/** Write the groups; the first of each leads. A value no data set had (the instrument values nobody uses) is left alone. */
function write(m: WsModel, f: Family, sets: readonly SampleId[], groups: readonly SampleId[][], params: readonly WsParam[], old: ReadonlyMap<SampleId, WsParam | undefined>): WsModel {
  const map = new Map(groups.map((g, i) => [g[0], params[i]] as const));
  return writeGroups(m, f, sets, groups, map, old);
}
