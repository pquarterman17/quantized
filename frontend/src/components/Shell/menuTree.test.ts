// The menu bar as data (GUI_REDESIGN_PLAN sections 2 and 4): the row caps that
// replaced the 360 px root-height budget, and no dangling or repeated entry.
import { describe, expect, it } from "vitest";

import { buildAppActions } from "../../appCommands";
import { useApp } from "../../store/useApp";
import { LISTED_TWICE, TREE_PATHS } from "./menuPaths";
import { registry } from "./menuTestKit.testkit";
import { MENU_TREE, type MenuEntry } from "./menuTree";

const ROOT_CAP = 16;
const FLYOUT_CAP = 14;
const HEADERS_ABOVE = 8;

/** Commands published by hooks once their host mounts; the registry here has none. */
const HOOK_IDS = /^(window-|layout-|history-|figure-save|recent-project-|relink-sources|paste-workbook|take-over-editing|open-as-copy)/;

const isHeader = (e: MenuEntry) => typeof e === "object" && "header" in e;
/** Rows a reader sees: not separators, not headers. */
const rowCount = (items: readonly MenuEntry[]) => items.filter((e) => e !== "-" && !isHeader(e)).length;

function flyouts(entries: readonly MenuEntry[], path: string): [string, readonly MenuEntry[]][] {
  return entries.flatMap((e) =>
    typeof e === "object" && "flyout" in e
      ? [[`${path} > ${e.flyout}`, e.items] as [string, readonly MenuEntry[]], ...flyouts(e.items, `${path} > ${e.flyout}`)]
      : [],
  );
}

function ids(entries: readonly MenuEntry[]): string[] {
  return entries.flatMap((e) => {
    if (typeof e === "string") return e === "-" ? [] : [e];
    if ("id" in e) return [e.id];
    if ("any" in e) return [...e.any];
    return "flyout" in e ? ids(e.items) : [];
  });
}

describe("menu tree", () => {
  const menus = Object.entries(MENU_TREE);

  it(`keeps every root at ${ROOT_CAP} rows or fewer`, () => {
    expect(menus.filter(([, t]) => rowCount(t) > ROOT_CAP).map(([m, t]) => `${m}: ${rowCount(t)}`)).toEqual([]);
  });

  it(`keeps every flyout at ${FLYOUT_CAP} rows or fewer, with headers above ${HEADERS_ABOVE}`, () => {
    const bad = menus.flatMap(([m, t]) => flyouts(t, m)).flatMap(([path, items]) => {
      const n = rowCount(items);
      if (n > FLYOUT_CAP) return [`${path}: ${n} rows`];
      return n > HEADERS_ABOVE && !items.some(isHeader) ? [`${path}: ${n} rows and no header`] : [];
    });
    expect(bad).toEqual([]);
  });

  it("lists every command that is not search-only", () => {
    const lost = registry().filter((a) => !a.paletteOnly && !a.perEntity && !TREE_PATHS.has(a.id));
    expect(lost.map((a) => a.id)).toEqual([]);
  });

  it("names only real commands, each in one place", () => {
    const real = new Set(buildAppActions(useApp.getState).map((a) => a.id));
    const all = menus.flatMap(([, t]) => ids(t));
    expect(all.filter((id) => !real.has(id) && !HOOK_IDS.test(id))).toEqual([]);
    expect(all.filter((id, i) => all.indexOf(id) !== i && !LISTED_TWICE.has(id))).toEqual([]);
  });
});
