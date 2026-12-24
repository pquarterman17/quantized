// Where the menu tree (menuTree.ts) puts each command, looked up by id.
import { menuHome } from "./appMenuPlacement";
import { MENU_TREE, type MenuEntry } from "./menuTree";

/** Ids the tree lists in two places on purpose (section 4 prints both). */
export const LISTED_TWICE: ReadonlySet<string> = new Set(["window-new", "sample-gallery"]);

function entryIds(entries: readonly MenuEntry[], path: string, out: [string, string][]): [string, string][] {
  for (const e of entries) {
    if (typeof e === "string") {
      if (e !== "-") out.push([e, path]);
    } else if ("id" in e) out.push([e.id, path]);
    else if ("any" in e) for (const id of e.any) out.push([id, path]);
    else if ("flyout" in e) entryIds(e.items, `${path} ▸ ${e.flyout}`, out);
  }
  return out;
}

/** Every id the tree lists, with where ("File ▸ Export"); the first listing wins. */
export const TREE_PATHS: ReadonlyMap<string, string> = new Map(
  Object.entries(MENU_TREE).flatMap(([menu, entries]) => entryIds(entries, menu, [])).reverse(),
);

/** Where a command is, for the palette and Help: its menu path, or its group when no menu lists it. */
export function menuPath(id: string, group: string): string {
  return TREE_PATHS.get(id) ?? (id.startsWith("recent-project-") ? "File ▸ Open recent" : menuHome(id, group));
}
