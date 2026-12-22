// Reflectometry workspace: the edits of repeat groups on a whole model (group rows, ungroup, count, top interface,
// move a group, insert a superlattice, write the repeats out). Pure. `stack` is "A" (the primary rows, `model.repeats`)
// or "B" (the mixture's second stack, `mixture.repeats`). Each returns the new model, or a sentence saying why not.
// The layer-row edits (insert, delete, move one row) live in reflWsLayerOps and keep the groups right; see reflWsRepeat.

import type { WsDrift, WsLayer, WsModel, WsParam, WsRepeat } from "./reflWsModel";
import { remapConstraints, remapSecondRefs } from "./reflWsLayerOps";
import { addGroup, dropGroup, groupOf, MAX_REPEAT_COUNT, orderedGroups, patchGroup, spanOf } from "./reflWsRepeat";

export type Stack = "A" | "B";

/** The most film rows a model may have after "write out all repeats" (a longer table cannot be read or edited). */
export const MAX_WRITE_OUT_ROWS = 60;

export const stackLayers = (m: WsModel, stack: Stack): WsLayer[] => (stack === "B" ? (m.mixture?.layers ?? []) : m.layers);
export const stackRepeats = (m: WsModel, stack: Stack): WsRepeat[] | undefined => (stack === "B" ? m.mixture?.repeats : m.repeats);

function withStack(m: WsModel, stack: Stack, layers: WsLayer[], repeats: WsRepeat[] | undefined, constraints = m.constraints): WsModel {
  if (stack === "B") {
    if (!m.mixture) return m;
    const { repeats: _old, ...rest } = m.mixture;
    return { ...m, constraints, mixture: { ...rest, layers, ...(repeats ? { repeats } : {}) } };
  }
  const { repeats: _old, ...rest } = m;
  return { ...rest, layers, constraints, ...(repeats ? { repeats } : {}) };
}

/** Group the rows `ids` (consecutive film rows) as one period repeated `count` times. */
export function groupRows(m: WsModel, stack: Stack, ids: readonly string[], count: number): { model: WsModel; id: string } | string {
  const r = addGroup(stackLayers(m, stack), stackRepeats(m, stack), ids, count);
  if (typeof r === "string") return r;
  return { model: withStack(m, stack, stackLayers(m, stack), r.repeats), id: r.id };
}

export function ungroup(m: WsModel, stack: Stack, groupId: string): WsModel {
  const cur = stackRepeats(m, stack);
  if (!cur?.some((g) => g.id === groupId)) return m;
  return withStack(m, stack, stackLayers(m, stack), dropGroup(cur, groupId));
}

export function setRepeatCount(m: WsModel, stack: Stack, groupId: string, count: number): WsModel | string {
  const r = patchGroup(stackRepeats(m, stack), groupId, { count });
  if (typeof r === "string") return r;
  return r === stackRepeats(m, stack) ? m : withStack(m, stack, stackLayers(m, stack), r);
}

/** Turn the separate roughness of the group's very top interface on (starting at the first row's roughness) or off. */
export function setTopInterface(m: WsModel, stack: Stack, groupId: string, on: boolean): WsModel {
  const layers = stackLayers(m, stack);
  const g = stackRepeats(m, stack)?.find((x) => x.id === groupId);
  const first = g ? layers.find((l) => l.id === g.layerIds[0]) : undefined;
  if (!g || !first) return m;
  if (on === (g.topRoughness !== undefined)) return m;
  const r = patchGroup(stackRepeats(m, stack), groupId, { topRoughness: on ? { ...first.roughness, vary: false } : null });
  return typeof r === "string" || !r ? m : withStack(m, stack, layers, r);
}

export function patchTopInterface(m: WsModel, stack: Stack, groupId: string, patch: Partial<WsParam>): WsModel {
  const g = stackRepeats(m, stack)?.find((x) => x.id === groupId);
  if (!g?.topRoughness) return m;
  const next = { ...g.topRoughness, ...patch };
  if (next.value === g.topRoughness.value && next.vary === g.topRoughness.vary && next.min === g.topRoughness.min && next.max === g.topRoughness.max) return m;
  const r = patchGroup(stackRepeats(m, stack), groupId, { topRoughness: next });
  return typeof r === "string" || !r ? m : withStack(m, stack, stackLayers(m, stack), r);
}

const NO_DRIFT: WsDrift = { on: true, thickness: { value: 0, vary: false, min: null, max: null }, roughness: { value: 0, vary: false, min: null, max: null } };

/** Turn the drift of the group's periods on (starting at no drift, or at the values it had when it was turned off) or off
 *  (the values stay for turning it on again). */
export function setDrift(m: WsModel, stack: Stack, groupId: string, on: boolean): WsModel {
  const g = stackRepeats(m, stack)?.find((x) => x.id === groupId);
  if (!g || on === (g.drift?.on ?? false)) return m;
  const r = patchGroup(stackRepeats(m, stack), groupId, { drift: { ...(g.drift ?? NO_DRIFT), on } });
  return typeof r === "string" || !r ? m : withStack(m, stack, stackLayers(m, stack), r);
}

export function patchDrift(m: WsModel, stack: Stack, groupId: string, which: "thickness" | "roughness", patch: Partial<WsParam>): WsModel {
  const g = stackRepeats(m, stack)?.find((x) => x.id === groupId);
  if (!g?.drift) return m;
  const next = { ...g.drift[which], ...patch };
  const cur = g.drift[which];
  if (next.value === cur.value && next.vary === cur.vary && next.min === cur.min && next.max === cur.max) return m;
  const r = patchGroup(stackRepeats(m, stack), groupId, { drift: { ...g.drift, [which]: next } });
  return typeof r === "string" || !r ? m : withStack(m, stack, stackLayers(m, stack), r);
}

/** Rewrite constraint references of the stack through `map` (old row index to new). */
function remap(m: WsModel, stack: Stack, map: (i: number) => number): WsModel["constraints"] {
  return stack === "B" ? remapSecondRefs(m.constraints, map) : remapConstraints(m.constraints, map);
}

/** Move the whole group so its first row sits at `toIndex` (clamped between the ambient and the substrate). A place inside
 *  another group is passed over: groups never nest, so the move lands on that group's far side. */
export function moveGroup(m: WsModel, stack: Stack, groupId: string, toIndex: number): WsModel {
  const layers = stackLayers(m, stack);
  const g = stackRepeats(m, stack)?.find((x) => x.id === groupId);
  const span = g ? spanOf(layers, g) : null;
  if (!g || !span) return m;
  const size = span.last - span.first + 1;
  let to = Math.max(1, Math.min(layers.length - 1 - size, Math.trunc(toIndex)));
  const block = layers.slice(span.first, span.last + 1);
  const rest = [...layers.slice(0, span.first), ...layers.slice(span.last + 1)];
  for (const other of orderedGroups(rest, stackRepeats(m, stack))) {
    if (to > other.span.first && to <= other.span.last) to = toIndex > span.first ? other.span.last + 1 : other.span.first;
  }
  if (to === span.first) return m;
  const next = [...rest.slice(0, to), ...block, ...rest.slice(to)];
  const at = new Map(next.map((l, i) => [l.id, i]));
  const map = (i: number): number => at.get(layers[i].id) ?? i;
  return withStack(m, stack, next, stackRepeats(m, stack), remap(m, stack, map));
}

/** Rows a model's stack would have after writing the group out. */
export function writeOutRows(m: WsModel, stack: Stack, groupId: string): number | null {
  const layers = stackLayers(m, stack);
  const g = stackRepeats(m, stack)?.find((x) => x.id === groupId);
  const span = g ? spanOf(layers, g) : null;
  return g && span ? layers.length + (g.count - 1) * (span.last - span.first + 1) : null;
}

/** Replace the group by its rows written out `count` times, so each period can differ. The copies are independent rows
 *  with the first period's values (a top-interface roughness, if on, goes into the first period's first row). Refused
 *  past MAX_WRITE_OUT_ROWS rows. Constraints that name rows below the group follow them. */
export function writeOut(m: WsModel, stack: Stack, groupId: string): WsModel | string {
  const layers = stackLayers(m, stack);
  const repeats = stackRepeats(m, stack);
  const g = repeats?.find((x) => x.id === groupId);
  const span = g ? spanOf(layers, g) : null;
  if (!g || !span) return "That repeat group cannot be written out.";
  const size = span.last - span.first + 1;
  const total = layers.length + (g.count - 1) * size;
  if (total > MAX_WRITE_OUT_ROWS) return `Writing out ${g.count} repeats would make ${total} layers; the table takes at most ${MAX_WRITE_OUT_ROWS}. Lower the count first, or keep the group.`;
  const used = new Set(layers.map((l) => l.id));
  let serial = layers.length;
  const fresh = (): string => {
    while (used.has(`layer-${serial}`) || used.has(`mix-layer-${serial}`)) serial++;
    const id = `${stack === "B" ? "mix-layer" : "layer"}-${serial}`;
    used.add(id);
    return id;
  };
  const members = layers.slice(span.first, span.last + 1);
  // With a drift on, period p is the listed one with its thickness times 1 + d u and its roughness plus s u (u from -1/2 to
  // 1/2 over the periods): the same rule the server writes the block out by, so the written-out table means the same stack.
  const d = g.drift?.on ? g.drift : undefined;
  const at = (l: WsLayer, p: number): WsLayer => {
    const u = g.count > 1 ? (p - (g.count - 1) / 2) / (g.count - 1) : 0;
    if (!d || (d.thickness.value === 0 && d.roughness.value === 0)) return l;
    return {
      ...l,
      thickness: { ...l.thickness, value: Math.max(0, l.thickness.value * (1 + d.thickness.value * u)) },
      roughness: { ...l.roughness, value: Math.max(0, l.roughness.value + d.roughness.value * u) },
    };
  };
  const copies: WsLayer[] = [];
  for (let r = 1; r < g.count; r++) copies.push(...members.map((l) => ({ ...at(l, r), id: fresh(), name: `${l.name} ${r + 1}` })));
  const firstPeriod = members.map((l, i) => (i === 0 && g.topRoughness ? { ...at(l, 0), roughness: g.topRoughness } : at(l, 0)));
  const next = [...layers.slice(0, span.first), ...firstPeriod, ...copies, ...layers.slice(span.last + 1)];
  const extra = (g.count - 1) * size;
  const constraints = remap(m, stack, (i) => (i > span.last ? i + extra : i));
  return withStack(m, stack, next, dropGroup(repeats, groupId), constraints);
}

/** Insert a period (rows without ids) after `afterId` as a new group of `count` repeats. After a row inside another group the period goes after that group. */
export function insertSuperlattice(m: WsModel, stack: Stack, afterId: string, period: readonly WsLayer[], count: number): { model: WsModel; ids: string[] } | string {
  const layers = stackLayers(m, stack);
  let at = layers.findIndex((l) => l.id === afterId);
  if (at < 0 || period.length === 0) return "Choose where to insert the superlattice.";
  const inside = groupOf(stackRepeats(m, stack), afterId);
  const inSpan = inside ? spanOf(layers, inside) : null;
  if (inSpan) at = inSpan.last;
  const index = Math.min(at + 1, layers.length - 1);
  const used = new Set(layers.map((l) => l.id));
  let serial = layers.length;
  const rows = period.map((l) => {
    while (used.has(`layer-${serial}`) || used.has(`mix-layer-${serial}`)) serial++;
    const id = `${stack === "B" ? "mix-layer" : "layer"}-${serial}`;
    used.add(id);
    return { ...l, id };
  });
  const next = [...layers.slice(0, index), ...rows, ...layers.slice(index)];
  const grown = addGroup(next, stackRepeats(m, stack), rows.map((r) => r.id), count);
  if (typeof grown === "string") return grown;
  const constraints = remap(m, stack, (i) => (i >= index ? i + rows.length : i));
  return { model: withStack(m, stack, next, grown.repeats, constraints), ids: rows.map((r) => r.id) };
}

/** The groups of a stack in request order with their positions, for display and compile. */
export const groupsWithSpans = (m: WsModel, stack: Stack) => orderedGroups(stackLayers(m, stack), stackRepeats(m, stack));

export { MAX_REPEAT_COUNT };
