// The palette's command rows for one query. Pure, so the grouping and the
// hiding of unavailable commands are testable without the dialog.
//
//   no query   "Recent" (run lately) then "Suggested" (lib/paletteSuggest);
//              with neither, or when asked for all, every command under its menu
//   a query    ranked "Results" (lib/paletteRank)
//
// Commands that cannot run now are left out, counted, and listed last under
// "Unavailable" when asked for. Except the best match for a query: it stays
// on top, shown disabled with its reason, so type-and-Enter never runs a
// different command than the one the query names.

import { menuHome } from "../Shell/appMenuPlacement";
import type { Action } from "../../store/commands";
import { rankActions } from "../../lib/paletteRank";
import { SUGGESTED_LIMIT } from "../../lib/paletteSuggest";
import { recentIds, type UsageMap } from "../../lib/paletteUsage";

export interface PaletteRow {
  a: Action;
  /** Indices into `a.label` to highlight. */
  hits: number[];
  group: string;
}

export const RECENT = "Recent";
export const SUGGESTED = "Suggested";
export const RESULTS = "Results";
export const UNAVAILABLE = "Unavailable";
export const RECENT_LIMIT = 5;
/** Rows rendered at most; a longer list asks for more typing. */
export const ROW_LIMIT = 100;

export interface CommandRows {
  rows: PaletteRow[];
  /** Commands matched but not runnable now (listed when `showUnavailable`). */
  unavailable: number;
  /** Matches left out by ROW_LIMIT (browsing all commands is not limited). */
  truncated: number;
  /** An empty query with Recent / Suggested only: the rest can be asked for. */
  more: boolean;
}

export interface CommandRowsInput {
  actions: readonly Action[];
  query: string;
  usage: UsageMap;
  now: number;
  suggested: readonly string[];
  isOff: (id: string) => boolean;
  showUnavailable: boolean;
  showAll?: boolean;
}

const row = (a: Action, group: string, hits: number[] = []): PaletteRow => ({ a, hits, group });

function result(rows: PaletteRow[], off: PaletteRow[], show: boolean, limit = ROW_LIMIT): CommandRows {
  const all = show ? [...rows, ...off] : rows;
  return { rows: all.slice(0, limit), unavailable: off.length, truncated: Math.max(0, all.length - limit), more: false };
}

export function commandRows({ actions, query, usage, now, suggested, isOff, showUnavailable, showAll = false }: CommandRowsInput): CommandRows {
  if (query) {
    const ranked = rankActions(actions, query, usage, now);
    const on = ranked.filter((r) => !isOff(r.a.id));
    // An enabled match that scores as well (the same name) takes its place instead.
    const named = ranked.length && isOff(ranked[0].a.id) && !(on[0] && on[0].score >= ranked[0].score) ? ranked[0] : undefined;
    return result(
      [...(named ? [named] : []), ...on].map((r) => row(r.a, RESULTS, r.hits)),
      ranked.filter((r) => r !== named && isOff(r.a.id)).map((r) => row(r.a, UNAVAILABLE, r.hits)),
      showUnavailable,
    );
  }
  const byId = new Map(actions.map((a) => [a.id, a]));
  const pick = (ids: readonly string[]) =>
    ids.flatMap((id) => {
      const a = byId.get(id);
      return a && !isOff(id) ? [a] : [];
    });
  // A destructive command is never offered as "repeat last": Ctrl+K, Enter would be one key from it.
  const recent = pick(recentIds(usage, Number.MAX_SAFE_INTEGER))
    .filter((a) => !a.perEntity && !a.danger)
    .slice(0, RECENT_LIMIT);
  const seen = new Set(recent.map((a) => a.id));
  const next = pick(suggested).filter((a) => !seen.has(a.id)).slice(0, SUGGESTED_LIMIT);
  const short = [...recent.map((a) => row(a, RECENT)), ...next.map((a) => row(a, SUGGESTED))];
  const shown = new Set(short.map((r) => r.a.id));
  if (short.length && !showAll) {
    return { rows: short, unavailable: 0, truncated: 0, more: actions.some((a) => !shown.has(a.id)) };
  }
  // Everything else, each menu's commands together.
  const homes = new Map<string, PaletteRow[]>();
  for (const a of actions) {
    if (isOff(a.id) || shown.has(a.id)) continue;
    const home = menuHome(a.id, a.group);
    homes.set(home, [...(homes.get(home) ?? []), row(a, home)]);
  }
  return result(
    [...short, ...[...homes.values()].flat()],
    actions.filter((a) => isOff(a.id)).map((a) => row(a, UNAVAILABLE)),
    showUnavailable,
    actions.length,
  );
}
