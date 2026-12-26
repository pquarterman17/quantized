// The "What moved" Help topic: where a command sat (and what it was called)
// before the menu bar became eight menus, and where it is now. Only the old
// half is written down (menuBaseline.ts, frozen); the new half is read from the
// menu tree, so every command that moved or was renamed has a row.

import type { Action } from "../store/commands";
import type { HelpItem } from "./helpContent";
import { MENU_BASELINE } from "./menuBaseline";
import { formatShortcut, isMacPlatform } from "./shortcutFormat";

/** A command's menu row now: the flyout path, the text the row shows, and the header it sits under. */
export interface MenuRow {
  path: string;
  label: string;
  header?: string;
  /** The command's other listings, for the few the menus print twice. */
  also?: readonly MenuRow[];
}

/** Old command -> the rows that took its place, when it has none of its own. */
export const REPLACED_BY: Readonly<Record<string, readonly string[]>> = {
  demo: ["sample-gallery"],
  "load-sample": ["sample-gallery"],
  "export-csv": ["export-data"],
  "export-hdf5": ["export-data"],
  "export-worksheet": ["export-data"],
  "export-consolidated": ["export-data"],
  "waterfall-export": ["export-data"],
  "export-figure-quick": ["quick-export"],
  "figure-builder": ["export-figure"],
  "export-pdf": ["export-figure"],
  "export-svg": ["export-figure"],
  "export-png": ["export-figure"],
  "plot-in-new-window": ["window-new"],
  "scale-x-linear": ["xLog"],
  "scale-x-log": ["xLog"],
  "scale-y-linear": ["yLog"],
  "scale-y-log": ["yLog"],
  yTickFormat: ["xTickFormat"],
  "add-curve-from": ["layer-contents"],
  "signal-normalize-peak": ["signal-normalize"],
  "signal-normalize-range": ["signal-normalize"],
  "signal-normalize-zscore": ["signal-normalize"],
  "signal-normalize-area": ["signal-normalize"],
  "signal-normalize-reference": ["signal-normalize"],
  workflow: ["layout-toggle-analysis"],
  "reset-tool-windows": ["layout-reset"],
  "window-layout-preview": ["window-layout-windows"],
  "layout-tile-all": ["window-tile"],
};

/** Old places that were generated lists, not commands. */
const MOVED_LISTS: readonly (readonly [string, string])[] = [
  ["Edit ▸ Undo history", "Edit ▸ History"],
  ["File ▸ Export figure again", "File ▸ Quick export (one click, in your Quick export format)"],
  ["Export ▸ As PDF…, As SVG…, As PNG…", "Export ▸ Export figure… (choose the format there), or Quick export"],
  ["File ▸ Recent", "File ▸ Open recent"],
  ["File ▸ Manage recent", "File ▸ Open recent ▸ Remove from list, or Clear recent"],
  ["Ctrl/Cmd+O for Import data", "Ctrl/Cmd+I (Ctrl/Cmd+O is Open…, which takes data files too)"],
  ["Ctrl/Cmd+N for New workbook", "File ▸ New ▸ Workbook (Ctrl/Cmd+N is New project in the desktop app)"],
  ["Start page ▸ Add demo dataset", "Start page ▸ Sample data… (the old demo is in the command search)"],
  ["Library ▸ Try an example", "Start page ▸ Sample data… ▸ Quick examples"],
  ["Format panel ▸ Edit…", "Format panel ▸ Format curve…, Format axis… or Format legend…; the commonest settings are beside it, live"],
  ["Format panel ▸ Axes ▸ Legend and Legend position", "Format panel ▸ Legend"],
  ["Format panel cards jumping to the top on selection", "Cards keep one order; the selected object's card opens and scrolls into view"],
  ["Library ▸ Details view button", "Library ▸ Browse, then Table (also View ▸ Library browser)"],
  ["Library ▸ Tiles view button", "Library ▸ Browse, then Tiles"],
];

const plain = (label: string): string => label.replace(/…$/, "");

const item = (was: string, now: string): HelpItem => ({ key: `moved:${was}`, title: `What moved: ${was}`, detail: `Now: ${now}`, meta: "What moved" });

/** One Help topic per command whose menu place or name changed and that is
 *  registered now. `rows` is what the menus list (the tree lives with the menu
 *  bar, not in lib/). */
export function movedHelpItems(
  actions: readonly Action[],
  rows: ReadonlyMap<string, MenuRow>,
  isMac: boolean = isMacPlatform(),
): HelpItem[] {
  const byId = new Map(actions.map((a) => [a.id, a]));
  const search = `command search (${formatShortcut("⌘K", isMac)})`;
  // Two rows of one flyout can read alike ("Log"): the header tells them apart.
  const uses = new Map<string, number>();
  const listings = (r: MenuRow): readonly MenuRow[] => [r, ...(r.also ?? [])];
  const menuOfPath = (p: string): string => p.split(" ▸ ")[0]!;
  for (const r of rows.values()) uses.set(`${r.path} ▸ ${r.label}`, (uses.get(`${r.path} ▸ ${r.label}`) ?? 0) + 1);
  const place = (r: MenuRow): string => {
    const full = `${r.path} ▸ ${r.label}`;
    return r.header && (uses.get(`${r.path} ▸ ${r.label}`) ?? 0) > 1 ? `${full} (under ${r.header})` : full;
  };
  const moved = MENU_BASELINE.flatMap(([id, path, label]) => {
    const a = byId.get(id);
    if (!a) return [];
    const was = `${path} ▸ ${label}`;
    const row = rows.get(id);
    if (row) {
      const all = listings(row);
      if (all.some((r) => r.path === path && plain(r.label) === label)) return [];
      // Listed twice: answer with the one still in the old menu, else with both.
      const here = all.filter((r) => menuOfPath(r.path) === menuOfPath(path));
      return [item(was, (here.length ? here : all).map(place).join(" or "))];
    }
    const instead = (REPLACED_BY[id] ?? []).flatMap((r) => rows.get(r) ?? []).flatMap(listings).map(place);
    const searched = `${search}: ${a.label}`;
    if (!instead.length) return [item(was, searched)];
    return [item(was, a.paletteOnly ? `${instead.join(" or ")}. The old command is in ${searched}` : instead.join(" or "))];
  });
  // Start-page buttons that are now only menu rows: named by the row as the menu draws it.
  const buttons = [["Start page ▸ Paste from clipboard", "paste-data"], ["Start page ▸ Import with options…", "import-wizard"]].flatMap(([was, id]) => {
    const row = rows.get(id!);
    const chord = byId.get(id!)?.shortcut;
    return row ? [item(was!, chord ? `${place(row)} (${formatShortcut(chord, isMac)})` : place(row))] : [];
  });
  return [...moved, ...buttons, ...MOVED_LISTS.map(([was, now]) => item(was, now))];
}
