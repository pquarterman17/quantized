// Reflectometry workspace: repeat groups (a superlattice) held by layer IDENTITY. Pure; no React, no store.
//
// A group is a run of consecutive film rows of one stack, written `count` times (calc/refl_repeat.py). Because it
// holds layer ids, an edit of the rows can never move it onto other layers; every edit below says what it does to
// the groups of the stack it touches:
//   - insert a row after a member that is not the group's last: the new row joins (it is inside the period);
//     after the last member, or after any other row: it stays outside.
//   - delete a member: it leaves the group; a group left with no layer disappears.
//   - move a member to a place inside the group's own span: it stays in the group, reordered; to a place outside
//     the span: it leaves the group. Move a row that is not a member to a place strictly between two members: it
//     joins; anywhere else (above, below, "past" the group) it does not.
//   - a group is never nested, never overlaps another, and never holds a row that is not a film row.
// A stack here is `{ layers, repeats }`: the primary stack's rows with `model.repeats`, or the second stack's rows
// with `mixture.repeats`. Positions (first/last) are computed at compile time only (`spanOf`).

import type { WsLayer, WsRepeat } from "./reflWsModel";

/** The backend's limits (calc/refl_repeat.py): one count from 1 to 500, at most eight groups per request. */
export const MAX_REPEAT_COUNT = 500;
export const MAX_REPEAT_GROUPS = 8;

export interface RepeatSpan {
  first: number;
  last: number;
}

/** Where the group's layers sit now, or null when one is missing or they are not one consecutive run. */
export function spanOf(layers: readonly WsLayer[], g: WsRepeat): RepeatSpan | null {
  if (g.layerIds.length === 0) return null;
  const at = g.layerIds.map((id) => layers.findIndex((l) => l.id === id));
  if (at.some((i) => i < 0)) return null;
  const first = Math.min(...at);
  const last = Math.max(...at);
  if (last - first + 1 !== g.layerIds.length || new Set(at).size !== at.length) return null;
  return { first, last };
}

/** The group that holds the row, if any. */
export function groupOf(repeats: readonly WsRepeat[] | undefined, layerId: string): WsRepeat | undefined {
  return repeats?.find((g) => g.layerIds.includes(layerId));
}

/** The groups in the order the request lists them (top of the stack first). Groups that do not resolve are left out. */
export function orderedGroups(layers: readonly WsLayer[], repeats: readonly WsRepeat[] | undefined): { group: WsRepeat; span: RepeatSpan }[] {
  const out: { group: WsRepeat; span: RepeatSpan }[] = [];
  for (const group of repeats ?? []) {
    const span = spanOf(layers, group);
    if (span) out.push({ group, span });
  }
  return out.sort((a, b) => a.span.first - b.span.first);
}

/** Plain sentences for a stack whose groups cannot be sent as they are (empty when they can). `who` names the stack. */
export function repeatProblems(layers: readonly WsLayer[], repeats: readonly WsRepeat[] | undefined, who = ""): string[] {
  const out: string[] = [];
  const n = layers.length;
  const seen = new Set<number>();
  for (const g of repeats ?? []) {
    const span = spanOf(layers, g);
    if (!span) {
      out.push(`${who}A repeat group no longer matches consecutive layers. Ungroup it and group the layers again.`);
      continue;
    }
    if (span.first < 1 || span.last > n - 2) out.push(`${who}A repeat group can only hold film layers, not the incident medium or the substrate.`);
    if (!Number.isInteger(g.count) || g.count < 1 || g.count > MAX_REPEAT_COUNT) out.push(`${who}The repeat count must be a whole number from 1 to ${MAX_REPEAT_COUNT}.`);
    for (let i = span.first; i <= span.last; i++) {
      if (seen.has(i)) {
        out.push(`${who}Repeat groups cannot overlap or be nested.`);
        break;
      }
      seen.add(i);
    }
    if (g.topRoughness && g.topRoughness.value < 0) out.push(`${who}The roughness of the top interface of a repeat group cannot be negative.`);
    if (g.drift?.on) out.push(...driftProblems(g.drift, layers.slice(span.first, span.last + 1).map((l) => l.roughness.value), who));
  }
  return out;
}

/** Why a drift cannot be used as it stands (plain sentences; the server refuses the same cases). `roughness` are the
 *  group's own layer roughnesses. */
export function driftProblems(drift: NonNullable<WsRepeat["drift"]>, roughness: readonly number[], who = ""): string[] {
  const out: string[] = [];
  const t = drift.thickness;
  const edge = (v: number | null | undefined, fallback: number): number => Math.abs(v ?? fallback);
  if (!Number.isFinite(t.value) || Math.abs(t.value) >= 2 || (t.vary && Math.max(edge(t.min, 0), edge(t.max, 0)) >= 2)) {
    out.push(`${who}The thickness drift of a repeat group must stay between -200 % and 200 %.`);
  }
  const s = drift.roughness.value;
  if (!Number.isFinite(s)) out.push(`${who}The roughness drift of a repeat group must be a number.`);
  else if (roughness.some((r) => r < Math.abs(s) / 2)) out.push(`${who}The roughness drift of a repeat group is more than twice the roughness of one of its layers, so a period would get a negative roughness.`);
  return out;
}

const sameIds = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/** The groups after row `newId` was inserted after row `afterId` (at `layers`, which already holds it). */
export function repeatsAfterInsert(
  repeats: readonly WsRepeat[] | undefined,
  layers: readonly WsLayer[],
  afterId: string,
  newId: string,
): WsRepeat[] | undefined {
  const g = groupOf(repeats, afterId);
  if (!repeats || !g) return repeats as WsRepeat[] | undefined;
  const members = g.layerIds;
  if (members[members.length - 1] === afterId) return repeats as WsRepeat[];
  const ids = [...members];
  ids.splice(ids.indexOf(afterId) + 1, 0, newId);
  const sorted = [...ids].sort((a, b) => layers.findIndex((l) => l.id === a) - layers.findIndex((l) => l.id === b));
  return repeats.map((r) => (r === g ? { ...r, layerIds: sorted } : r));
}

/** The groups after row `id` was removed: it leaves its group; an empty group disappears. */
export function repeatsAfterDelete(repeats: readonly WsRepeat[] | undefined, id: string): WsRepeat[] | undefined {
  const g = groupOf(repeats, id);
  if (!repeats || !g) return repeats as WsRepeat[] | undefined;
  const ids = g.layerIds.filter((x) => x !== id);
  const out = ids.length === 0 ? repeats.filter((r) => r !== g) : repeats.map((r) => (r === g ? { ...r, layerIds: ids } : r));
  return out.length ? out : undefined;
}

/** The groups after row `id` moved from `before` to `after` (its new index `to`). */
export function repeatsAfterMove(
  repeats: readonly WsRepeat[] | undefined,
  before: readonly WsLayer[],
  after: readonly WsLayer[],
  id: string,
  to: number,
): WsRepeat[] | undefined {
  if (!repeats?.length) return repeats as WsRepeat[] | undefined;
  const own = groupOf(repeats, id);
  const next = repeats.flatMap((g): WsRepeat[] => {
    if (g === own) {
      const span = spanOf(before, g);
      if (span && to >= span.first && to <= span.last) {
        const ids = [...g.layerIds].sort((a, b) => after.findIndex((l) => l.id === a) - after.findIndex((l) => l.id === b));
        return [sameIds(ids, g.layerIds) ? g : { ...g, layerIds: ids }];
      }
      const rest = g.layerIds.filter((x) => x !== id);
      return rest.length ? [{ ...g, layerIds: rest }] : [];
    }
    // The members' extent now, whether or not the moved row sits between them.
    const at = g.layerIds.map((x) => after.findIndex((l) => l.id === x));
    if (at.some((i) => i < 0) || to <= Math.min(...at) || to >= Math.max(...at)) return [g];
    const ids = [...g.layerIds, id].sort((a, b) => after.findIndex((l) => l.id === a) - after.findIndex((l) => l.id === b));
    return [{ ...g, layerIds: ids }];
  });
  return next.length ? next : undefined;
}

function nextGroupId(repeats: readonly WsRepeat[] | undefined): string {
  const used = new Set((repeats ?? []).map((g) => g.id));
  let n = used.size + 1;
  while (used.has(`repeat-${n}`)) n++;
  return `repeat-${n}`;
}

/** A new group over `ids` (any order; they must be consecutive film rows that no group holds yet), or the reason it cannot be. */
export function addGroup(
  layers: readonly WsLayer[],
  repeats: readonly WsRepeat[] | undefined,
  ids: readonly string[],
  count: number,
): { repeats: WsRepeat[]; id: string } | string {
  if (ids.length === 0) return "Select the layers to repeat first.";
  if (!Number.isInteger(count) || count < 1 || count > MAX_REPEAT_COUNT) return `The repeat count must be a whole number from 1 to ${MAX_REPEAT_COUNT}.`;
  if ((repeats?.length ?? 0) >= MAX_REPEAT_GROUPS) return `A model can have at most ${MAX_REPEAT_GROUPS} repeat groups.`;
  const sorted = [...ids].sort((a, b) => layers.findIndex((l) => l.id === a) - layers.findIndex((l) => l.id === b));
  const trial: WsRepeat = { id: "", layerIds: sorted, count };
  const span = spanOf(layers, trial);
  if (!span) return "Select layers that sit next to each other.";
  if (span.first < 1 || span.last > layers.length - 2) return "The incident medium and the substrate cannot be repeated.";
  if (sorted.some((id) => groupOf(repeats, id))) return "Some of these layers are already in a repeat group. Ungroup it first (groups cannot be nested or overlap).";
  const group = { ...trial, id: nextGroupId(repeats) };
  return { repeats: [...(repeats ?? []), group], id: group.id };
}

/** The group with `patch` applied (the SAME array when nothing changes); a count outside 1..500 is refused with a sentence. */
export function patchGroup(
  repeats: readonly WsRepeat[] | undefined,
  id: string,
  patch: { count?: number; topRoughness?: WsRepeat["topRoughness"] | null; drift?: WsRepeat["drift"] },
): WsRepeat[] | string | undefined {
  const g = repeats?.find((r) => r.id === id);
  if (!repeats || !g) return repeats as WsRepeat[] | undefined;
  if (patch.count !== undefined && (!Number.isInteger(patch.count) || patch.count < 1 || patch.count > MAX_REPEAT_COUNT)) return `The repeat count must be a whole number from 1 to ${MAX_REPEAT_COUNT}.`;
  const next: WsRepeat = { ...g };
  if (patch.count !== undefined) next.count = patch.count;
  if (patch.topRoughness === null) delete next.topRoughness;
  else if (patch.topRoughness) next.topRoughness = patch.topRoughness;
  if (patch.drift) next.drift = patch.drift;
  if (next.count === g.count && next.topRoughness === g.topRoughness && next.drift === g.drift) return repeats as WsRepeat[];
  return repeats.map((r) => (r === g ? next : r));
}

/** The groups without `id`; undefined when none are left. */
export function dropGroup(repeats: readonly WsRepeat[] | undefined, id: string): WsRepeat[] | undefined {
  const out = (repeats ?? []).filter((r) => r.id !== id);
  return out.length ? out : undefined;
}
