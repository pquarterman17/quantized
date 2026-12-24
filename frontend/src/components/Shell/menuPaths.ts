// Where the menu tree (menuTree.ts) puts each command, looked up by id.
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

/** Palette-only commands that belong to another menu than their group. */
const UNDER_FILE: ReadonlySet<string> = new Set(["export-figure-quick", "figure-builder", "export-pdf", "export-svg", "export-png"]);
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
