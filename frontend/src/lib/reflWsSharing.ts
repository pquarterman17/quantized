// Reflectometry workspace: how one value is shared between the data sets of a film. Pure: no React, no store.
//
// A value of the layer table (a thickness, an SLD, a magnetic SLD ...) has ONE of four states:
//
//   fixed     the fit leaves it alone (what the data sets share is kept as it is)
//   shared    one value for all data sets, fitted
//   separate  every data set has its own value, fitted
//   groups    data sets in the same group (A, B ...) share one value, fitted
//
// There is no second copy of this state. It is READ from the cells the fit request is built from, and WRITTEN back into them:
//
//   * the first data set's value is the layer's own cell (`L1.msld`); another data set's own value is its cell
//     (`S2.L1.msld`, an entry of `perSample`); a data set without a cell of its own follows the first one (the engine's rule);
//   * a group is a tie on the wire: every member but the first is a constraint `S3.L1.msld = S2.L1.msld` whose id starts
//     with GROUP_TIE. The member also keeps a cell of its own, a mirror of the group's value that is never fitted, so a fit's
//     result and the sample strip find a value there;
//   * a value a data set had of its own, and gave up by joining a group, is set aside in `layer.kept` and comes back when the
//     data set stands alone again: changing the state never discards a number the user typed.
//
// Constraints the user wrote are never touched. When one of them sets a cell of the value, the value is "locked": a choice that
// would have to change how it is shared is refused with a sentence, and nothing changes.
//
// The unit is "one value of one layer"; `valueOf` names it so a second kind of value (the instrument values of a data set) can
// be read the same way later.

import { isDomainTie } from "./reflWsDomain";
import type { LayerField, SampleId, WsConstraint, WsLayer, WsModel, WsParam } from "./reflWsModel";

export const GROUP_TIE = "grp-tie-";
export const isGroupTie = (c: WsConstraint): boolean => c.id.startsWith(GROUP_TIE);

export type ShareState = "fixed" | "shared" | "separate" | "groups";
/** A group's letter: "A" to "H". */
export type Letter = string;

export const LETTERS: readonly Letter[] = ["A", "B", "C", "D", "E", "F", "G", "H"];

/** What the menu asks for. `groups` gives the letter of each data set (a data set without one joins the first group). */
export type Choice = { state: "fixed" } | { state: "shared" } | { state: "separate" } | { state: "groups"; letters: Partial<Record<SampleId, Letter>> };

export interface Sharing {
  state: ShareState;
  /** The data sets, in order (the first is the layer's own cell). */
  sets: SampleId[];
  /** The group of each data set: "A" for all of them when shared, one letter each when separate. */
  letters: Record<string, Letter>;
  /** The data set whose cell holds each data set's value (a member of a group: the group's first member). */
  leaders: Record<string, SampleId>;
  /** The structure alone: what the state would be if the value were fitted. */
  structure: Exclude<ShareState, "fixed">;
  /** Some value of the group is fitted. */
  free: boolean;
  /** Set when a constraint the user wrote sets a cell of this value: the sentence to show instead of changing anything. */
  locked: string | null;
}

// Any layer field name (the optional columns the engine adds, such as dead layers, are named the same way): the name is not listed here.
const CELL = /^(?:(S[1-8])\.)?L(\d+)\.([a-z][a-z_]*)$/;

interface Cell {
  sample: SampleId;
  layer: number;
  field: LayerField;
}

function parseCell(name: string): Cell | null {
  const m = CELL.exec(name.trim());
  return m ? { sample: (m[1] ?? "S1") as SampleId, layer: Number(m[2]), field: m[3] as LayerField } : null;
}

const wire = (layer: number, field: LayerField, sample: SampleId): string => `${sample === "S1" ? "" : `${sample}.`}L${layer}.${field}`;

/** The data sets: every sample a measured curve is fitted against, and the first one (the engine sends no other). */
export function dataSets(model: WsModel): SampleId[] {
  const used = new Set(model.data.map((d) => d.sample));
  return model.samples.map((s) => s.id).filter((id) => id === "S1" || used.has(id));
}

const paramOf = (layer: WsLayer, field: LayerField, sample: SampleId): WsParam | undefined => (sample === "S1" ? layer[field] : layer.perSample[sample]?.[field]);

/** The ties of one value: follower data set to the data set it follows. */
function tiesOf(model: WsModel, index: number, field: LayerField): Map<SampleId, SampleId> {
  const out = new Map<SampleId, SampleId>();
  for (const c of model.constraints) {
    if (!isGroupTie(c)) continue;
    const to = parseCell(c.target);
    const from = parseCell(c.expr);
    if (to && from && to.layer === index && from.layer === index && to.field === field && from.field === field) out.set(to.sample, from.sample);
  }
  return out;
}

function lockOf(model: WsModel, index: number, field: LayerField): string | null {
  for (const c of model.constraints) {
    if (isGroupTie(c) || isDomainTie(c)) continue;
    const t = parseCell(c.target);
    if (t && t.layer === index && t.field === field) return "A constraint you wrote sets this value. Delete it to change how the value is shared.";
  }
  return null;
}

function rootOf(layer: WsLayer, field: LayerField, ties: ReadonlyMap<SampleId, SampleId>, sample: SampleId): SampleId {
  let at = sample;
  for (let k = 0; k < 9 && ties.has(at); k++) at = ties.get(at) as SampleId;
  if (at === "S1" || layer.perSample[at]?.[field]) return at;
  return "S1";
}

/** How the value `field` of the layer is shared now, or null when the layer is not there. */
export function readSharing(model: WsModel, layerId: string, field: LayerField): Sharing | null {
  const index = model.layers.findIndex((l) => l.id === layerId);
  if (index < 0) return null;
  const layer = model.layers[index];
  const sets = dataSets(model);
  const ties = tiesOf(model, index, field);
  const leaders: Record<string, SampleId> = {};
  const roots: SampleId[] = [];
  for (const s of sets) {
    const r = rootOf(layer, field, ties, s);
    leaders[s] = r;
    if (!roots.includes(r)) roots.push(r);
  }
  const letters: Record<string, Letter> = {};
  for (const s of sets) letters[s] = LETTERS[roots.indexOf(leaders[s])] ?? "H";
  const structure = roots.length <= 1 ? "shared" : roots.length >= sets.length ? "separate" : "groups";
  const free = roots.some((r) => paramOf(layer, field, r)?.vary === true);
  return { state: free ? structure : "fixed", sets, letters, leaders, structure, free, locked: lockOf(model, index, field) };
}

/** The value a data set shows and fits: its group's. */
export function valueOf(model: WsModel, layerId: string, field: LayerField, sample: SampleId): WsParam | null {
  const info = readSharing(model, layerId, field);
  const layer = model.layers.find((l) => l.id === layerId);
  if (!info || !layer) return null;
  return paramOf(layer, field, info.leaders[sample] ?? "S1") ?? layer[field];
}

/** The cell (wire name) that holds a data set's value: where a fit reports it. */
export function cellOf(model: WsModel, layerId: string, field: LayerField, sample: SampleId): string | null {
  const info = readSharing(model, layerId, field);
  const index = model.layers.findIndex((l) => l.id === layerId);
  return info && index >= 0 ? wire(index, field, info.leaders[sample] ?? "S1") : null;
}

// ── writing ─────────────────────────────────────────────────────────────────

const withLayer = (m: WsModel, id: string, fn: (l: WsLayer) => WsLayer): WsModel => {
  const at = m.layers.findIndex((l) => l.id === id);
  return at < 0 ? m : { ...m, layers: m.layers.map((l, i) => (i === at ? fn(l) : l)) };
};

function putCell(l: WsLayer, field: LayerField, sample: SampleId, p: WsParam): WsLayer {
  return sample === "S1" ? { ...l, [field]: p } : { ...l, perSample: { ...l.perSample, [sample]: { ...l.perSample[sample], [field]: p } } };
}

function dropCell(l: WsLayer, field: LayerField, sample: SampleId): WsLayer {
  const mine = l.perSample[sample];
  if (!mine || mine[field] === undefined) return l;
  const { [field]: _gone, ...rest } = mine;
  const { [sample]: _own, ...others } = l.perSample;
  return { ...l, perSample: Object.keys(rest).length ? { ...others, [sample]: rest } : others };
}

function keep(l: WsLayer, field: LayerField, sample: SampleId, p: WsParam): WsLayer {
  return { ...l, kept: { ...l.kept, [sample]: { ...l.kept?.[sample], [field]: p } } };
}

function takeKept(l: WsLayer, field: LayerField, sample: SampleId): WsParam | undefined {
  return l.kept?.[sample]?.[field];
}

function nextTieId(constraints: readonly WsConstraint[]): () => string {
  const used = new Set(constraints.map((c) => c.id));
  let n = 1;
  return () => {
    while (used.has(`${GROUP_TIE}${n}`)) n++;
    used.add(`${GROUP_TIE}${n}`);
    return `${GROUP_TIE}${n}`;
  };
}

/** The groups a choice asks for: each a list of data sets, the first of which holds the value. */
function groupsOf(choice: Choice, info: Sharing): SampleId[][] {
  if (choice.state === "shared") return [info.sets];
  if (choice.state === "separate") return info.sets.map((s) => [s]);
  if (choice.state === "fixed") {
    const out: SampleId[][] = [];
    for (const s of info.sets) {
      const g = out.find((x) => x[0] === info.leaders[s]);
      if (g) g.push(s);
      else out.push([s]);
    }
    return out;
  }
  const out = new Map<Letter, SampleId[]>();
  for (const s of info.sets) {
    const letter = choice.letters[s] ?? LETTERS[0];
    out.set(letter, [...(out.get(letter) ?? []), s]);
  }
  // The first data set always leads its own group, whatever order the letters came in.
  return [...out.values()].sort((a, b) => info.sets.indexOf(a[0]) - info.sets.indexOf(b[0]));
}

/** The model with the value shared as `choice` says, or `{ refused }` (a sentence) when it cannot be, with nothing changed. */
export function applySharing(model: WsModel, layerId: string, field: LayerField, choice: Choice): WsModel | { refused: string } {
  const info = readSharing(model, layerId, field);
  const index = model.layers.findIndex((l) => l.id === layerId);
  if (!info || index < 0) return model;
  if (info.locked) return { refused: info.locked };
  const groups = groupsOf(choice, info);
  const fit = choice.state !== "fixed";
  let layer = model.layers[index];
  const before = layer;
  const current = (s: SampleId): WsParam => paramOf(layer, field, info.leaders[s]) ?? layer[field];
  const wasLeader = (s: SampleId): boolean => info.leaders[s] === s;
  const next = new Map<SampleId, WsParam>(); // the value of each group's first member
  for (const g of groups) {
    const lead = g[0];
    const own = lead === "S1" ? layer[field] : wasLeader(lead) ? paramOf(layer, field, lead) : undefined;
    const base = own ?? takeKept(layer, field, lead) ?? current(lead);
    next.set(lead, { ...base, vary: fit });
  }
  // Every data set that held a value of its own and does not now: set the value aside.
  for (const s of info.sets) {
    if (s === "S1") continue;
    const had = layer.perSample[s]?.[field];
    const leads = groups.some((g) => g[0] === s);
    if (had && !leads && wasLeader(s)) layer = keep(layer, field, s, had);
    layer = dropCell(layer, field, s);
  }
  const ties: [SampleId, SampleId][] = [];
  for (const g of groups) {
    const lead = g[0];
    const value = next.get(lead) as WsParam;
    layer = putCell(layer, field, lead, value);
    for (const f of g.slice(1)) {
      if (groups.length < info.sets.length || choice.state === "groups") layer = putCell(layer, field, f, { ...value, vary: false });
      ties.push([f, lead]);
    }
  }
  // A shared value is the engine's default (no cell, no tie): the mirrors are for groups of a few of the data sets only.
  if (groups.length === 1) {
    for (const s of info.sets.slice(1)) layer = dropCell(layer, field, s);
    ties.length = 0;
  }
  const kept = layer;
  const fresh = nextTieId(model.constraints);
  const target = (s: SampleId): string => wire(index, field, s);
  const rest = model.constraints.filter((c) => {
    if (!isGroupTie(c)) return true;
    const to = parseCell(c.target);
    return !(to && to.layer === index && to.field === field);
  });
  const constraints = [...rest, ...ties.map(([from, to]): WsConstraint => ({ id: fresh(), target: target(from), expr: target(to) }))];
  const same = kept === before && constraints.length === model.constraints.length && constraints.every((c, i) => c === model.constraints[i]);
  if (same) return model;
  return { ...withLayer(model, layerId, () => kept), constraints };
}

/** A data set's value typed: the group's value changes, and so do the mirrors of the group's other members. */
export function setSharedValue(model: WsModel, layerId: string, field: LayerField, sample: SampleId, patch: Partial<WsParam>): WsModel {
  const info = readSharing(model, layerId, field);
  if (!info) return model;
  const lead = info.leaders[sample] ?? "S1";
  return withLayer(model, layerId, (l) => {
    const cur = paramOf(l, field, lead) ?? l[field];
    const merged = { ...cur, ...patch };
    if (JSON.stringify(cur) === JSON.stringify(merged) && (lead === "S1" || l.perSample[lead]?.[field])) return l;
    let out = putCell(l, field, lead, merged);
    for (const s of info.sets) {
      if (s === lead || info.leaders[s] !== lead || !out.perSample[s]?.[field]) continue;
      out = putCell(out, field, s, { ...merged, vary: false });
    }
    return out;
  });
}

/** The limits of the value: the same for every group's value. A null is "no limit" (the default bounds apply). */
export function setSharedLimits(model: WsModel, layerId: string, field: LayerField, limits: { min?: number | null; max?: number | null }): WsModel {
  const info = readSharing(model, layerId, field);
  if (!info) return model;
  let out = model;
  for (const lead of new Set(Object.values(info.leaders))) out = setSharedValue(out, layerId, field, lead, limits);
  return out;
}

/** The value fitted or fixed: every group's value at once. */
export function setSharedFree(model: WsModel, layerId: string, field: LayerField, free: boolean): WsModel {
  const info = readSharing(model, layerId, field);
  if (!info) return model;
  let out = model;
  for (const lead of new Set(Object.values(info.leaders))) out = withLayer(out, layerId, (l) => (paramOf(l, field, lead)?.vary === free ? l : putCell(l, field, lead, { ...(paramOf(l, field, lead) ?? l[field]), vary: free })));
  return out;
}

// ── starting states and repairs ─────────────────────────────────────────────

/** A new data set starts with its own magnetic SLD in every film layer: that value differs from field to field. */
export function withSeparateMsld(model: WsModel, sample: SampleId): WsModel {
  if (sample === "S1") return model;
  const last = model.layers.length - 1;
  return {
    ...model,
    layers: model.layers.map((l, i) => (i === 0 || i === last || l.perSample[sample]?.msld ? l : putCell(l, "msld", sample, { ...l.msld }))),
  };
}

/** Group ties whose data sets or layers are gone are dropped, and a data set left with no cell of its own follows the first. */
export function healSharing(model: WsModel): WsModel {
  const ids = new Set(model.samples.map((s) => s.id));
  const ok = (name: string): boolean => {
    const c = parseCell(name);
    return !!c && ids.has(c.sample) && c.layer < model.layers.length;
  };
  const constraints = model.constraints.filter((c) => !isGroupTie(c) || (ok(c.target) && ok(c.expr)));
  return constraints.length === model.constraints.length ? model : { ...model, constraints };
}
