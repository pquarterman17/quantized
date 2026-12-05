// Edits of a filter's entry list, shared by the filter bar and the Data filter window. Pure: a list in, a new list out.
// A filter is OR of groups, each group the AND of its entries (lib/filterEngine.ts); an entry's group is `g` (absent = 0).

import type { ColumnFilter, DataFilter } from "./types";

export type Join = "and" | "or";

const groupOf = (f: ColumnFilter): number => f.g ?? 0;

const withGroup = (f: ColumnFilter, g: number): ColumnFilter => {
  const { g: _old, ...rest } = f;
  return g > 0 ? { ...rest, g } : rest;
};

/** `list` with `entry` added: "and" joins the group of the last entry, "or" starts a new group. The entry goes after the last
 *  entry of its group, so a group stays together. */
export function addEntry(list: DataFilter, entry: ColumnFilter, join: Join): DataFilter {
  if (list.length === 0) return [withGroup(entry, 0)];
  const g = join === "or" ? Math.max(...list.map(groupOf)) + 1 : groupOf(list[list.length - 1]);
  let last = -1;
  list.forEach((f, k) => { if (groupOf(f) === g) last = k; });
  const at = last < 0 ? list.length : last + 1;
  return [...list.slice(0, at), withGroup(entry, g), ...list.slice(at)];
}

/** Entry `i` replaced by `entry`, which keeps the group and the on/off state of the one it replaces. */
export function replaceEntry(list: DataFilter, i: number, entry: ColumnFilter): DataFilter {
  const old = list[i];
  if (!old) return list;
  const next = withGroup(entry, groupOf(old));
  return list.map((f, k) => (k === i ? (old.off ? { ...next, off: true as const } : next) : f));
}

export const removeEntry = (list: DataFilter, i: number): DataFilter => list.filter((_, k) => k !== i);

/** Entry `i` switched off (kept in the filter, saying nothing), or back on. */
export function toggleEntry(list: DataFilter, i: number): DataFilter {
  return list.map((f, k) => {
    if (k !== i) return f;
    const { off: _off, ...rest } = f;
    return f.off ? rest : { ...rest, off: true as const };
  });
}

/** Entries that are switched on and mean something. */
export const inUse = (list: readonly ColumnFilter[]): ColumnFilter[] => list.filter((f) => !f.off);

/** Do two or more groups exist (so that "or" is in play)? */
export const hasGroups = (list: readonly ColumnFilter[]): boolean => new Set(list.map(groupOf)).size > 1;

/** An entry moved into another list joins its first group: the narrowing it brings there is the plain "and". */
export const asPlain = (f: ColumnFilter): ColumnFilter => withGroup(f, 0);
export { groupOf };
