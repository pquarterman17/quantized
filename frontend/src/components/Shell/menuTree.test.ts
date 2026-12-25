// The menu bar as data (GUI_REDESIGN_PLAN sections 2 and 4): the row caps that
// replaced the 360 px root-height budget, and no dangling or repeated entry.
import { describe, expect, it } from "vitest";

import { menuState } from "../../commands/menuState";
import type { Action } from "../../store/commands";
import { LISTED_TWICE, TREE_PATHS } from "./menuPaths";
import { menuOf, outline, registry } from "./menuTestKit.testkit";
import { MENU_TREE, type MenuEntry } from "./menuTree";

const ROOT_CAP = 16;
const FLYOUT_CAP = 14;
const HEADERS_ABOVE = 8;

/** Rows made from data, so no registry can hold them ahead of time. */
const DYNAMIC_IDS = /^recent-project-/;

/** Listed ids that are no registered command (a typo drops a row in silence). */
const unknown = (listed: readonly string[], actions: readonly Action[]): string[] => {
  const real = new Set(actions.map((a) => a.id));
  return listed.filter((id) => !real.has(id) && !DYNAMIC_IDS.test(id));
};

/** A radio group (commands/menuState.ts) brings its own header. */
const headed = (id: string): boolean => {
  const state = menuState(id);
  return !!state && "rows" in state && state.rows.some((r) => "header" in r);
};
const isHeader = (e: MenuEntry) => (typeof e === "string" ? headed(e) : "header" in e);
/** Rows a reader sees: not separators, not headers. */
const rowCount = (items: readonly MenuEntry[]) => items.filter((e) => e !== "-" && !(typeof e === "object" && "header" in e)).length;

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
    if ("first" in e) return [...e.first];
    return "flyout" in e ? ids(e.items) : [];
  });
}

describe("menu tree", () => {
  const menus = Object.entries(MENU_TREE);

  // The basic types restyle the focused graph, so no "New …" flyout may hold them.
  it("lists the plot-type switches under Plot type, not under New plot", () => {
    const holding = flyouts(MENU_TREE.Plot, "Plot").filter(([, items]) => ids(items).some((id) => id.startsWith("new-plot-") || id === "plot-type"));
    expect(holding.map(([path]) => path)).toEqual(["Plot > Plot type"]);
  });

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

  it("catches a mistyped hook-command id", () => {
    expect(unknown(["window-popout", "window-popuot", "layout-rest"], registry())).toEqual(["window-popuot", "layout-rest"]);
  });

  it("gives the classic layout, which has no window host, a reset row and a workflow row", () => {
    const classic = registry().filter((a) => !a.id.startsWith("layout-"));
    const view = outline(menuOf("View", classic));
    expect(view).toMatch(/Layout >[\s\S]*Reset window positions/);
    expect(view).toContain("Show workflow");
    expect(outline(menuOf("View", registry()))).not.toContain("Reset window positions");
  });

  it("marks every command whose label asks for something, hook commands included", () => {
    const unmarked = registry().filter((a) => a.label.endsWith("…") && !a.perEntity && !a.danger && !a.opensDialog);
    expect(unmarked.map((a) => a.id)).toEqual([]);
  });

  it("names only real commands, each in one place", () => {
    const all = menus.flatMap(([, t]) => ids(t));
    expect(unknown(all, registry())).toEqual([]);
    expect(all.filter((id, i) => all.indexOf(id) !== i && !LISTED_TWICE.has(id))).toEqual([]);
  });
});
