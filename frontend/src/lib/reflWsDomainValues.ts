// Reflectometry workspace: what the MODEL gives for a layer value, constraints and ties applied, as opposed to the number typed in its cell.
// The second domain's own magnetic profile starts from it and is shown by it (lib/reflWsDomain.ts). Pure: no React, no store.

import { evaluate, exprNames } from "./reflWsConstraints";
import { layerAlias } from "./reflWsLayerOps";
import type { LayerField, WsConstraint, WsModel } from "./reflWsModel";

const CELL = /^(B\.)?L(\d+)\.(thickness|sld|isld|roughness|msld|mangle|dead_above|dead_below)$/;
const KNOT = /^L(\d+)\.knot(\d+)\.(sld|isld)$/;
const FRIENDLY = /^(B\.)?([A-Za-z_]\w*)\.(thickness|sld|isld|roughness|msld|mangle|dead_above|dead_below)$/;

/** A name as a constraint writes it -> the positional one (a layer's name is turned into its place). */
function positional(m: WsModel, name: string): string {
  if (CELL.test(name) || KNOT.test(name)) return name;
  const hit = FRIENDLY.exec(name);
  const at = hit ? m.layers.findIndex((l) => layerAlias(l.name) === hit[2]) : -1;
  return hit && at >= 0 ? `${hit[1] ?? ""}L${at}.${hit[3]}` : name;
}

/** The value of a wire name in this model, under the user's constraints `user`; NaN when the model does not give one. */
export function modelValues(m: WsModel, user: readonly WsConstraint[]): (name: string) => number {
  const system = new Map(user.map((c) => [positional(m, c.target.trim()), c.expr]));
  const mix = m.mixture;
  const cell = (name: string, seen: Set<string>): number => {
    let hit: RegExpExecArray | null;
    if ((hit = CELL.exec(name))) {
      const [, second, index, field] = hit;
      const i = Number(index);
      if (!second) return m.layers[i]?.[field as LayerField]?.value ?? NaN;
      const id = m.layers[i]?.id ?? "";
      // By id: a layer operation leaves the second stack's rows in their old order until they are derived again.
      const own = (field === "msld" || field === "mangle") && mix?.own?.includes(id) ? mix.layers.find((l) => l.id === `dom-${id}`) : undefined;
      return own ? own[field as "msld"].value : value(`L${i}.${field}`, seen);
    }
    if ((hit = KNOT.exec(name))) return m.layers[Number(hit[1])]?.graded?.[hit[3] === "sld" ? "knots" : "isld"]?.[Number(hit[2])] ?? NaN;
    if (name === "scale" || name === "background") return m.globals[name].value;
    if (name === "theta_offset") return m.globals.thetaOffset?.value ?? 0;
    if (name === "sample_broadening") return m.globals.broadening?.value ?? 0;
    if (name === "mix.fraction") return mix?.fraction.value ?? NaN;
    return NaN;
  };
  const value = (raw: string, seen: Set<string> = new Set()): number => {
    const name = positional(m, raw.replace(/\[@S1\]$/, ""));
    const expr = system.get(name);
    if (expr === undefined || seen.has(name)) return cell(name, seen);
    const inner = new Set(seen).add(name);
    const found = exprNames(expr);
    const result = Array.isArray(found) ? evaluate(expr, new Map(found.map((n) => [n.name, value(n.name, inner)]))) : null;
    return result?.ok && Number.isFinite(result.value) ? result.value : cell(name, seen);
  };
  return (name) => value(name);
}

/** The layers whose second-domain rows are shown: either domain has a moment there, or a value is the user's own. */
export function shownOwnLayers(m: WsModel, user: readonly WsConstraint[] = m.constraints.filter((c) => !/^(?:dom-tie-|mix-tie-dom-)/.test(c.id))): number[] {
  const mix = m.mixture;
  if (!mix?.own) return [];
  const value = modelValues(m, user);
  return m.layers.flatMap((l, i) => {
    const second = mix.layers[i];
    if (!second || !mix.own?.includes(l.id)) return [];
    const nonzero = [value(`L${i}.msld`), value(`B.L${i}.msld`)].some((v) => v !== 0);
    const theirs = mix.from?.[l.id] === undefined || mix.turned?.includes(l.id) || second.mangle.value !== mix.moment?.angle.value || second.mangle.vary;
    return nonzero || l.msld.vary || second.msld.vary || theirs ? [i] : [];
  });
}

/** Which second-stack values the constraints `user` name, on either side, by the layer's number or by its name. */
export function secondNames(m: WsModel, user: readonly WsConstraint[]): (at: number, field: "msld" | "mangle") => boolean {
  const names = new Set(user.flatMap((c) => (`${c.target} ${c.expr}`.match(/[\w.]+/g) ?? []).map((n) => positional(m, n))));
  return (at, field) => names.has(`B.L${at}.${field}`);
}
