// Reflectometry workspace: how ONE value is shared between the data sets of a film. Pure: no React, no store.
//
// A value (a layer's thickness, an SLD, a magnetic SLD ...; a data set's scale, background, angle offset, broadening) has ONE
// of four states:
//
//   fixed     the fit leaves it alone (what the data sets share is kept as it is)
//   shared    one value for all data sets, fitted
//   separate  every data set has its own value, fitted
//   groups    data sets in the same group (A, B ...) share one value, fitted
//
// There is no second copy of this state. It is READ from the cells the fit request is built from and WRITTEN back into them:
//
//   * the first data set's value is the primary cell (a layer's own `L1.msld`, the model's `scale`); another data set's own
//     value is a cell of its own (`S2.L1.msld`, `S2.scale`); a data set without a cell follows the first (the engine's rule);
//   * a group is a tie on the wire: every member but the first is a constraint `S3.L1.msld = S2.L1.msld` whose id starts with
//     GROUP_TIE. The member keeps a cell of its own, a mirror of the group's value that is never fitted, so a fit's result and
//     the sample strip find a value there;
//   * a value a data set had of its own and gave up is set aside (`kept`) and comes back when the data set stands alone again.
//
// Constraints the user wrote are never touched. When one of them sets a cell of the value, the value is "locked": a choice that
// would have to change how it is shared is refused with a sentence, and nothing changes.
//
// A `Family` says where the cells of one value live; reflWsSharing.ts (layer values) and reflWsSetSharing.ts (a data set's own
// scale, background ...) build one each, and everything else here works for both.

import { isDomainTie } from "./reflWsDomain";
import type { SampleId, WsConstraint, WsModel, WsParam } from "./reflWsModel";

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
  /** The data sets, in order (the first is the primary). */
  sets: SampleId[];
  /** The group of each data set: "A" for all of them when shared, one letter each when separate. */
  letters: Record<string, Letter>;
  /** The data set whose cell holds each data set's value (a member of a group: the group's first member). */
  leaders: Record<string, SampleId>;
  /** The structure alone: what the state would be if the value were fitted. */
  structure: Exclude<ShareState, "fixed">;
  /** Some value of the group is fitted. */
  free: boolean;
  /** Every group's value is fitted (`free` with some of them fixed is a mixed state). */
  allFree: boolean;
  /** Set when a constraint the user wrote sets a cell of this value: the sentence to show instead of changing anything. */
  locked: string | null;
}

/** Where the cells of one value live. */
export interface Family {
  /** The wire name of a data set's cell. */
  wire: (m: WsModel, id: SampleId) => string;
  /** The data set a wire name is a cell of, when it is a cell of THIS value; else null. */
  sampleOf: (m: WsModel, name: string) => SampleId | null;
  /** A data set's own cell (the primary's for S1); undefined when it has none. */
  own: (m: WsModel, id: SampleId) => WsParam | undefined;
  put: (m: WsModel, id: SampleId, p: WsParam) => WsModel;
  /** Remove a data set's own cell (never the primary's). */
  drop: (m: WsModel, id: SampleId) => WsModel;
  kept: (m: WsModel, id: SampleId) => WsParam | undefined;
  keep: (m: WsModel, id: SampleId, p: WsParam) => WsModel;
  /** The value the primary shows when it has no cell at all (an instrument value nobody uses): fixed 0. */
  blank: WsParam;
}

/** The data sets: every sample a measured curve is fitted against, and the first one. */
export function dataSetIds(model: WsModel): SampleId[] {
  const used = new Set(model.data.map((d) => d.sample));
  return model.samples.map((s) => s.id).filter((id) => id === "S1" || used.has(id));
}

const LOCKED = "A constraint you wrote sets this value. Delete it to change how the value is shared.";

function tiesOf(m: WsModel, f: Family): Map<SampleId, SampleId> {
  const out = new Map<SampleId, SampleId>();
  for (const c of m.constraints) {
    if (!isGroupTie(c)) continue;
    const to = f.sampleOf(m, c.target);
    const from = f.sampleOf(m, c.expr);
    if (to && from) out.set(to, from);
  }
  return out;
}

function lockOf(m: WsModel, f: Family): string | null {
  for (const c of m.constraints) {
    if (isGroupTie(c) || isDomainTie(c)) continue;
    if (f.sampleOf(m, c.target)) return LOCKED;
  }
  return null;
}

/** How the value is shared now. */
export function readFamily(m: WsModel, f: Family): Sharing {
  const sets = dataSetIds(m);
  const ties = tiesOf(m, f);
  const leaders: Record<string, SampleId> = {};
  const roots: SampleId[] = [];
  for (const s of sets) {
    let at: SampleId = s;
    for (let k = 0; k < 9 && ties.has(at); k++) at = ties.get(at) as SampleId;
    const r: SampleId = at === "S1" || f.own(m, at) ? at : "S1";
    leaders[s] = r;
    if (!roots.includes(r)) roots.push(r);
  }
  const letters: Record<string, Letter> = {};
  for (const s of sets) letters[s] = LETTERS[roots.indexOf(leaders[s])] ?? "H";
  const structure = roots.length <= 1 ? "shared" : roots.length >= sets.length ? "separate" : "groups";
  const free = roots.some((r) => (f.own(m, r) ?? f.blank).vary === true);
  const allFree = roots.every((r) => (f.own(m, r) ?? f.blank).vary === true);
  return { state: free ? structure : "fixed", sets, letters, leaders, structure, free, allFree, locked: lockOf(m, f) };
}

/** The value a data set shows and fits: its group's. */
export function familyValue(m: WsModel, f: Family, sample: SampleId): WsParam {
  const info = readFamily(m, f);
  return f.own(m, info.leaders[sample] ?? "S1") ?? f.blank;
}

/** The cell (wire name) that holds a data set's value: where a fit reports it. */
export function familyCell(m: WsModel, f: Family, sample: SampleId): string {
  return f.wire(m, readFamily(m, f).leaders[sample] ?? "S1");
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

/** Write a structure: `groups` (the first of each leads) with the value of each group's leader. Everything else about the value
 *  (the cells, the mirrors, the ties) follows. `old` are the cells the data sets had before, to set aside. */
export function writeGroups(m: WsModel, f: Family, sets: readonly SampleId[], groups: readonly SampleId[][], params: ReadonlyMap<SampleId, WsParam>, old: ReadonlyMap<SampleId, WsParam | undefined>): WsModel {
  let out = m;
  // Every data set that held a value of its own and does not lead now: set the value aside.
  for (const s of sets) {
    if (s === "S1") continue;
    const had = old.get(s);
    if (had && !groups.some((g) => g[0] === s)) out = f.keep(out, s, had);
    out = f.drop(out, s);
  }
  const ties: [SampleId, SampleId][] = [];
  for (const g of groups) {
    const lead = g[0];
    const value = params.get(lead) as WsParam;
    out = f.put(out, lead, value);
    for (const member of g.slice(1)) {
      // A shared value is the engine's default (no cell, no tie): mirrors and ties are for groups of a few of the data sets only.
      if (groups.length > 1) {
        out = f.put(out, member, { ...value, vary: false });
        ties.push([member, lead]);
      }
    }
  }
  const fresh = nextTieId(out.constraints);
  const rest = out.constraints.filter((c) => !(isGroupTie(c) && f.sampleOf(out, c.target) !== null));
  const constraints = [...rest, ...ties.map(([from, to]): WsConstraint => ({ id: fresh(), target: f.wire(out, from), expr: f.wire(out, to) }))];
  return { ...out, constraints };
}

/** The model with the value shared as `choice` says, or `{ refused }` (a sentence) when it cannot be, with nothing changed. */
export function applyFamily(m: WsModel, f: Family, choice: Choice): WsModel | { refused: string } {
  const info = readFamily(m, f);
  if (info.locked) return { refused: info.locked };
  const groups = groupsOf(choice, info);
  const fit = choice.state !== "fixed";
  const current = (s: SampleId): WsParam => f.own(m, info.leaders[s]) ?? f.blank;
  const wasLeader = (s: SampleId): boolean => info.leaders[s] === s;
  const params = new Map<SampleId, WsParam>();
  for (const g of groups) {
    const lead = g[0];
    const own = lead === "S1" || wasLeader(lead) ? f.own(m, lead) : undefined;
    params.set(lead, { ...(own ?? f.kept(m, lead) ?? current(lead)), vary: fit });
  }
  const old = new Map(info.sets.map((s) => [s, wasLeader(s) ? f.own(m, s) : undefined]));
  const next = writeGroups(m, f, info.sets, groups, params, old);
  return JSON.stringify([next.layers, next.samples, next.globals, next.constraints, next.mixture]) === JSON.stringify([m.layers, m.samples, m.globals, m.constraints, m.mixture]) ? m : next;
}

/** Choose how a value is shared (the same for all, its own per data set, groups) without touching whether it is fitted: the box beside
 *  the number is the only thing that does that. Fixed values keep the structure too. */
export function chooseStructure(m: WsModel, f: Family, choice: Exclude<Choice, { state: "fixed" }>): WsModel | { refused: string } {
  const was = readFamily(m, f);
  const out = applyFamily(m, f, choice);
  if ("refused" in out) return out;
  // applyFamily fits what it shares; the choice here only shares: the fitted-or-not state is put back as it was, group by group.
  return setFamilyFree(out, f, was.free);
}

/** A data set's value typed: the group's value changes, and so do the mirrors of the group's other members. */
export function setFamilyValue(m: WsModel, f: Family, sample: SampleId, patch: Partial<WsParam>): WsModel {
  const info = readFamily(m, f);
  const lead = info.leaders[sample] ?? "S1";
  const cur = f.own(m, lead) ?? f.blank;
  const merged = { ...cur, ...patch };
  if (JSON.stringify(cur) === JSON.stringify(merged) && (lead === "S1" ? f.own(m, "S1") !== undefined : true)) return m;
  let out = f.put(m, lead, merged);
  for (const s of info.sets) {
    if (s === lead || info.leaders[s] !== lead || !f.own(out, s)) continue;
    out = f.put(out, s, { ...merged, vary: false });
  }
  return out;
}

/** The limits of the value: the same for every group's value. A null is "no limit" (the default bounds apply). */
export function setFamilyLimits(m: WsModel, f: Family, limits: { min?: number | null; max?: number | null }): WsModel {
  let out = m;
  for (const lead of new Set(Object.values(readFamily(m, f).leaders))) out = setFamilyValue(out, f, lead, limits);
  return out;
}

/** The value fitted or fixed: every group's value at once. */
export function setFamilyFree(m: WsModel, f: Family, free: boolean): WsModel {
  let out = m;
  for (const lead of new Set(Object.values(readFamily(m, f).leaders))) out = setFamilyValue(out, f, lead, { vary: free });
  return out;
}
