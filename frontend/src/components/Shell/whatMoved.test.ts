import { beforeAll, describe, expect, it } from "vitest";

import { MENU_BASELINE } from "../../lib/menuBaseline";
import { movedHelpItems, REPLACED_BY } from "../../lib/whatMoved";
import type { Action } from "../../store/commands";
import { useApp } from "../../store/useApp";
import { menuRows, TREE_PATHS } from "./menuPaths";
import { menuOf, MENUS, registry } from "./menuTestKit.testkit";

/** id -> [path, row text], read from the menus as they are really built. */
function built(actions: readonly Action[]): Map<string, [string, string][]> {
  let ran = "";
  const stubbed = actions.map((a) => ({ ...a, hidden: false, run: () => void (ran = a.id) }));
  const out = new Map<string, [string, string][]>();
  const leaves: [string, string, () => void][] = [];
  type Items = ReturnType<typeof menuOf>;
  const walk = (items: Items, path: string) => {
    for (const i of items) {
      if ("submenu" in i && i.submenu) walk(i.submenu, `${path} ▸ ${i.label}`);
      else if ("run" in i) leaves.push([path, i.label, i.run]);
    }
  };
  for (const menu of MENUS) walk(menuOf(menu, stubbed), menu);
  for (const [path, label, run] of leaves) {
    ran = "";
    run();
    if (ran) out.set(ran, [...(out.get(ran) ?? []), [path, label]]);
  }
  return out;
}

const bare = (s: string) => s.replace(/ \(now [^)]*\)$/, "").replace(/…$/, "");

describe("What moved", () => {
  let actions: Action[];
  beforeAll(() => {
    useApp.setState({ layoutMode: "windows" });
    actions = registry();
  });
  const items = (mac = false) => movedHelpItems(actions, menuRows(actions), mac);
  const at = (was: string) => items().find((i) => i.title === `What moved: ${was}`)?.detail;

  it("still registers every command the old menus listed", () => {
    const ids = new Set(actions.map((a) => a.id));
    expect(MENU_BASELINE.filter(([id]) => !ids.has(id))).toEqual([]);
  });

  it("has a row for every command whose menu place or name changed", () => {
    const now = built(actions);
    const titles = new Set(items().map((i) => i.title));
    const missing = MENU_BASELINE.filter(([id, path, label]) => {
      const same = now.get(id)?.some(([at, text]) => at === path && bare(text) === label);
      return !same && !titles.has(`What moved: ${path} ▸ ${label}`);
    });
    expect(missing).toEqual([]);
    expect(new Set(items().map((i) => i.key)).size).toBe(items().length);
  });

  it("answers a listed command with the row the menu shows", () => {
    const now = built(actions);
    for (const [id, path, label] of MENU_BASELINE) {
      const all = now.get(id);
      const detail = at(`${path} ▸ ${label}`);
      if (!all || !detail) continue;
      const row = all.find((r) => r[0].split(" ▸ ")[0] === path.split(" ▸ ")[0]) ?? all[0]!;
      expect(detail, id).toContain(`${row[0]} ▸ ${row[1].replace(/ \(now [^)]*\)$/, "")}`);
      expect(detail, id).not.toContain("command search");
    }
  });

  it("names a replacement row that the tree lists", () => {
    for (const [id, to] of Object.entries(REPLACED_BY)) {
      expect(MENU_BASELINE.some(([old]) => old === id), id).toBe(true);
      expect(to.filter((t) => !TREE_PATHS.has(t)), id).toEqual([]);
    }
  });

  it("gives the old names the menu answers", () => {
    expect(at("Tools ▸ Calculators")).toBe("Now: Analyze ▸ Utilities ▸ Calculators…");
    expect(at("Analyze ▸ Normalize ▸ Normalize · peak = 1")).toBe(
      "Now: Analyze ▸ Signal processing ▸ Normalize…. The old command is in command search (Ctrl+K): Normalize · peak = 1…",
    );
    expect(at("File ▸ Import ▸ Import wizard")).toBe("Now: File ▸ Import ▸ With options…");
    expect(at("Plot ▸ Axes ▸ Cycle X axis scale")).toBe("Now: Plot ▸ Axes ▸ X axis scale");
    expect(at("Edit ▸ Undo history")).toBe("Now: Edit ▸ History");
    expect(at("Edit ▸ Command palette")).toContain("Now: command search (Ctrl+K)");
  });

  it("does not call a row moved that is still where it was", () => {
    expect(at("Window ▸ New graph window")).toBeUndefined();
    expect(at("Help ▸ Sample gallery")).toBe("Now: Help ▸ Sample data…");
    expect(at("Plot ▸ Plot in new window")).toContain("Now: File ▸ New ▸ Graph window or Window ▸ New graph window");
  });

  it("names the start page's and the Library's removed buttons by the rows that exist", () => {
    expect(at("Start page ▸ Paste from clipboard")).toBe("Now: Edit ▸ Paste (Ctrl+V)");
    expect(items(true).find((i) => i.title === "What moved: Start page ▸ Paste from clipboard")?.detail).toBe("Now: Edit ▸ Paste (⌘V)");
    expect(at("Start page ▸ Import with options…")).toBe("Now: File ▸ Import ▸ With options…");
    expect(at("Start page ▸ Add demo dataset")).toBe("Now: Start page ▸ Sample data… (the old demo is in the command search)");
    expect(at("Library ▸ Try an example")).toBe("Now: Start page ▸ Sample data… ▸ Quick examples");
  });

  it("shows the Mac chord on a Mac", () => {
    expect(items(true).find((i) => i.title === "What moved: Edit ▸ Command palette")?.detail).toContain("(⌘K)");
  });
});
