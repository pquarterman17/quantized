// Reflectometry workspace: ties and constraints that touch a data set which is switched off. The request carries no
// parameters for such a data set (the server refuses parameters of a data set no curve is assigned to), so a tie that points
// AT one of its values would silently read another number. Here those constraints are put right for the request only; the
// ones the user wrote stay in the model, so switching the data set on again brings the tie back. Pure.
//
//   - a constraint whose target is a value of the off data set is left out;
//   - a plain tie to a value of the off data set hands the lead to the first value tied to it (it becomes a free value of its
//     own, with the number it has) and the others follow that one;
//   - a formula that reads the off data set's value cannot be evaluated: a plain sentence says so.
//
// The FIRST data set's values are the model's own rows (`L1.msld`, `scale`), which the others follow, so they stay when it is
// off. Two of them must not: a scale (background, angle offset, broadening) no curve uses is refused by the server, so it is
// treated as an off value (`primaryGone`); a layer value every other data set has its own of would be fitted with nothing to
// determine it, so `holdUnread` fixes it.

import type { SampleId, SetField, WsConstraint, WsModel } from "../../../lib/reflWsModel";
import type { WireParam } from "./reflWsCompile";
import { exprNames } from "./reflWsConstraints";
import { hasOwn } from "./reflWsSetValues";

const BARE = /^[A-Za-z_][A-Za-z0-9_.]*(?:\[@S[1-8]\])?$/;
const SAMPLE = /^(S[2-8])\./;

/** The data set a wire name belongs to, null for the primary or a shared value. */
const sampleOf = (wire: string): SampleId | null => (SAMPLE.exec(wire)?.[1] as SampleId | undefined) ?? null;

const SET_VALUE = /^(?:scale|background|theta_offset|sample_broadening)$/;

/** Is `wire` a scale, background, angle offset or broadening of the first data set that no curve in use reads? */
function primaryGone(active: WsModel, wire: string): boolean {
  if (!SET_VALUE.test(wire) || active.data.length === 0) return false;
  return active.data.every((d) => d.sample !== "S1" && hasOwn(active, d.sample, wire as SetField));
}

/** The request's rows when the first data set is off: its instrument values nobody uses are left out, and any value no curve in
 *  use reads (directly, or through a tie or a formula) is not fitted. The same rows when the first data set is on. */
export function holdUnread(active: WsModel, rows: WireParam[]): WireParam[] {
  const sets = [...new Set(active.data.map((d) => d.sample))];
  if (sets.length === 0 || sets.includes("S1")) return rows;
  const kept = rows.filter((r) => !primaryGone(active, r.name));
  const byName = new Map(kept.map((r) => [r.name, r]));
  const read = new Set<string>();
  const visit = (name: string): void => {
    const r = byName.get(name);
    if (!r || read.has(name)) return;
    read.add(name);
    if (r.tie) visit(r.tie);
    const names = r.expr ? exprNames(r.expr) : [];
    if (Array.isArray(names)) for (const n of names) visit(n.name);
  };
  for (const r of kept) {
    if (SAMPLE.test(r.name)) visit(r.name);
    else if (sets.some((s) => !byName.has(`${s}.${r.name}`))) visit(r.name);
  }
  return kept.map((r) => (r.vary && !read.has(r.name) ? { ...r, vary: false } : r));
}

type Resolve = (model: WsModel, text: string) => { wire: string } | { error: string };

export function rerootOffTies(whole: WsModel, active: WsModel, resolveWireName: Resolve): { constraints: WsConstraint[]; problems: string[] } {
  const alive = new Set(active.data.map((d) => d.sample));
  const dead = (wire: string): boolean => {
    const s = sampleOf(wire);
    return s === null ? primaryGone(active, wire) : !alive.has(s) && whole.samples.some((x) => x.id === s);
  };
  const problems: string[] = [];
  const out: WsConstraint[] = [];
  /** off-data-set value -> the constraints that tie to it, in model order. */
  const heirs = new Map<string, WsConstraint[]>();
  for (const c of whole.constraints) {
    const t = resolveWireName(whole, c.target.trim());
    if ("error" in t) {
      out.push(c);
      continue;
    }
    if (dead(t.wire)) continue;
    const text = c.expr.trim();
    if (BARE.test(text)) {
      const e = resolveWireName(whole, text);
      if (!("error" in e) && dead(e.wire)) {
        heirs.set(e.wire, [...(heirs.get(e.wire) ?? []), { ...c, target: t.wire }]);
        continue;
      }
    } else {
      const names = text.match(/S[2-8]\.[A-Za-z_0-9.]+|[A-Za-z_][A-Za-z0-9_]*\.[A-Za-z_0-9.]+\[@S[2-8]\]|(?<![.\w])(?:scale|background|theta_offset|sample_broadening)(?![.\w])/g) ?? [];
      const hit = names.map((n) => resolveWireName(whole, n)).find((r) => !("error" in r) && dead(r.wire));
      if (hit && "wire" in hit) {
        problems.push(`${c.target} is worked out from ${hit.wire}, which belongs to a data set that is switched off. Switch it on or change the constraint.`);
        continue;
      }
    }
    out.push(c);
  }
  for (const [source, list] of heirs) {
    // The primary (or a shared value) leads first, then the lower data set.
    const sorted = [...list].sort((a, b) => (sampleOf(a.target) ?? "S0").localeCompare(sampleOf(b.target) ?? "S0"));
    const [lead, ...rest] = sorted;
    if (!lead) continue;
    for (const c of rest) out.push({ ...c, expr: lead.target });
    // The lead keeps its own number and becomes free of the tie: nothing is written for it.
    void source;
  }
  return { constraints: out, problems };
}

// ── groups that lose their leader ───────────────────────────────────────────
//
// A group of the value menu (lib/reflWsFamily) is a tie of every member to the group's first member. When that member's data set
// is off, the request leaves its value out and the next member leads: it becomes a free (or fixed) value of its own, with the
// number, the fixed/fitted flag and the limits the group had. `rerootOffTies` above re-points the ties; this puts the group's
// flag and limits on the new leader's own cell (which until now only mirrored the group, never fitted). Off then on gives the
// same request: the model on screen is not touched, this is a view of it for the request.

import { isGroupTie } from "../../../lib/reflWsFamily";
import type { LayerField, WsParam } from "../../../lib/reflWsModel";

const CELL = /^(?:(S[1-8])\.)?(L(\d+)\.([a-z][a-z_]*)|scale|background|theta_offset|sample_broadening)$/;
const SET_KEY = { scale: "scale", background: "background", theta_offset: "thetaOffset", sample_broadening: "broadening" } as const;

function paramAt(m: WsModel, sample: SampleId, name: string): WsParam | undefined {
  const hit = CELL.exec(name);
  if (!hit) return undefined;
  const rest = hit[2];
  if (hit[3] !== undefined) {
    const layer = m.layers[Number(hit[3])];
    const field = hit[4] as LayerField;
    return sample === "S1" ? layer?.[field] : layer?.perSample[sample]?.[field];
  }
  const key = SET_KEY[rest as keyof typeof SET_KEY];
  return sample === "S1" ? m.globals[key] : m.samples.find((s) => s.id === sample)?.[key];
}

function putParam(m: WsModel, sample: SampleId, name: string, p: WsParam): WsModel {
  const hit = CELL.exec(name);
  if (!hit || sample === "S1") return m;
  if (hit[3] !== undefined) {
    const at = Number(hit[3]);
    const field = hit[4] as LayerField;
    return { ...m, layers: m.layers.map((l, i) => (i === at ? { ...l, perSample: { ...l.perSample, [sample]: { ...l.perSample[sample], [field]: p } } } : l)) };
  }
  const key = SET_KEY[hit[2] as keyof typeof SET_KEY];
  return { ...m, samples: m.samples.map((s) => (s.id === sample ? { ...s, [key]: p } : s)) };
}

/** The active model with each group's new leader carrying the flag and limits of the leader that is switched off. */
export function promoteGroupHeirs(whole: WsModel, active: WsModel): WsModel {
  const alive = new Set(active.data.map((d) => d.sample));
  const known = new Set(whole.samples.map((s) => s.id));
  const sampleOf = (wire: string): SampleId => (SAMPLE.exec(wire)?.[1] as SampleId | undefined) ?? "S1";
  const dead = (wire: string): boolean => {
    const s = sampleOf(wire);
    return s === "S1" ? primaryGone(active, wire) : known.has(s) && !alive.has(s);
  };
  const first = new Map<string, string>(); // dead leader's wire -> the first member (wire) that follows it
  for (const c of whole.constraints) {
    if (!isGroupTie(c) || !dead(c.expr) || dead(c.target)) continue;
    const prev = first.get(c.expr);
    if (prev === undefined || sampleOf(c.target) < sampleOf(prev)) first.set(c.expr, c.target);
  }
  let out = active;
  for (const [leader, lead] of first) {
    const was = paramAt(whole, sampleOf(leader), leader.replace(SAMPLE, ""));
    const mine = paramAt(out, sampleOf(lead), lead.replace(SAMPLE, ""));
    if (was && mine) out = putParam(out, sampleOf(lead), lead.replace(SAMPLE, ""), { ...mine, vary: was.vary, min: was.min, max: was.max });
  }
  return out;
}
