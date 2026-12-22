// Reflectometry workspace: ties and constraints that touch a data set which is switched off. The request carries no
// parameters for such a data set (the server refuses parameters of a data set no curve is assigned to), so a tie that points
// AT one of its values would silently read another number. Here those constraints are put right for the request only; the
// ones the user wrote stay in the model, so switching the data set on again brings the tie back. Pure.
//
//   - a constraint whose target is a value of the off data set is left out;
//   - a plain tie to a value of the off data set hands the lead to the first value tied to it (it becomes a free value of its
//     own, with the number it has) and the others follow that one;
//   - a formula that reads the off data set's value cannot be evaluated: a plain sentence says so.

import type { SampleId, WsConstraint, WsModel } from "../../../lib/reflWsModel";

const BARE = /^[A-Za-z_][A-Za-z0-9_.]*(?:\[@S[1-8]\])?$/;
const SAMPLE = /^(S[2-8])\./;

/** The data set a wire name belongs to, null for the primary or a shared value. */
const sampleOf = (wire: string): SampleId | null => (SAMPLE.exec(wire)?.[1] as SampleId | undefined) ?? null;

type Resolve = (model: WsModel, text: string) => { wire: string } | { error: string };

export function rerootOffTies(whole: WsModel, active: WsModel, resolveWireName: Resolve): { constraints: WsConstraint[]; problems: string[] } {
  const alive = new Set(active.data.map((d) => d.sample));
  const dead = (wire: string): boolean => {
    const s = sampleOf(wire);
    return s !== null && !alive.has(s) && whole.samples.some((x) => x.id === s);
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
      const names = text.match(/S[2-8]\.[A-Za-z_0-9.]+|[A-Za-z_][A-Za-z0-9_]*\.[A-Za-z_0-9.]+\[@S[2-8]\]/g) ?? [];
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
