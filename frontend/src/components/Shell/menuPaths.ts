// Where the menu tree (menuTree.ts) puts each command, looked up by id.
import { menuState } from "../../commands/menuState";
import type { MenuRow } from "../../lib/whatMoved";
import type { Action } from "../../store/commands";
import { MENU_TREE, type MenuEntry } from "./menuTree";

/** Ids the tree lists in two places on purpose (section 4 prints both). */
export const LISTED_TWICE: ReadonlySet<string> = new Set(["window-new", "sample-gallery"]);

function entryIds(entries: readonly MenuEntry[], path: string, out: [string, string][]): [string, string][] {
  for (const e of entries) {
    if (typeof e === "string") {
      if (e !== "-") out.push([e, path]);
    } else if ("id" in e) out.push([e.id, path]);
    else if ("any" in e) for (const id of e.any) out.push([id, path]);
    else if ("first" in e) for (const id of e.first) out.push([id, path]);
    else if ("flyout" in e) entryIds(e.items, `${path} ▸ ${e.flyout}`, out);
  }
  return out;
}

/** Every id the tree lists, with where ("File ▸ Export"); the first listing wins. */
export const TREE_PATHS: ReadonlyMap<string, string> = new Map(
  Object.entries(MENU_TREE).flatMap(([menu, entries]) => entryIds(entries, menu, [])).reverse(),
);

/** What a command that shows state reads in the menu (commands/menuState.ts): its
 *  check row's name, or the header (or flyout) of its radio group. */
function shown(id: string): string | undefined {
  const state = menuState(id);
  if (!state) return undefined;
  if ("check" in state) return state.check.label;
  const first = state.rows[0];
  if (!first) return undefined;
  return "header" in first ? first.header : "label" in first ? first.label : undefined;
}

function addRows(entries: readonly MenuEntry[], path: string, byId: ReadonlyMap<string, Action>, out: Map<string, MenuRow>): void {
  let header: string | undefined;
  const add = (id: string, as?: string) => {
    const a = byId.get(id);
    if (!a) return;
    const row: MenuRow = { path, label: shown(id) ?? as ?? a.label, header };
    const first = out.get(id);
    if (!first) out.set(id, row);
    else if (LISTED_TWICE.has(id) && first.path !== path) out.set(id, { ...first, also: [...(first.also ?? []), row] });
  };
  for (const e of entries) {
    if (e === "-") header = undefined;
    else if (typeof e === "string") add(e);
    else if ("id" in e) add(e.id, e.as);
    else if ("any" in e) for (const id of e.any) add(id, e.as);
    else if ("first" in e) add(e.first.find((id) => byId.has(id)) ?? "");
    else if ("header" in e) header = e.header;
    else if ("flyout" in e) addRows(e.items, `${path} ▸ ${e.flyout}`, byId, out);
  }
}

/** What each listed command's row reads now, and where: only registered commands. */
export function menuRows(actions: readonly Action[]): Map<string, MenuRow> {
  const byId = new Map(actions.map((a) => [a.id, a]));
  const out = new Map<string, MenuRow>();
  for (const [menu, entries] of Object.entries(MENU_TREE)) addRows(entries, menu, byId, out);
  return out;
}

/** Palette-only commands that belong to another menu than their group. */
const UNDER_FILE: ReadonlySet<string> = new Set(["export-figure-quick", "export-figure-again", "figure-builder", "export-pdf", "export-svg", "export-png"]);
/** Registry groups whose menu merged into another. */
const MERGED: Readonly<Record<string, string>> = { Insert: "Plot", Tools: "Analyze" };

/** Where a command is, for the palette and Help: its menu path, or its menu when none lists it. */
export function menuPath(id: string, group: string): string {
  const listed = TREE_PATHS.get(id);
  if (listed) return listed;
  if (id.startsWith("recent-project-")) return "File ▸ Open recent";
  return UNDER_FILE.has(id) ? "File" : (MERGED[group] ?? group);
}

/** The menu alone: the palette's group header. */
export const menuName = (id: string, group: string): string => menuPath(id, group).split(" ▸ ")[0]!;
