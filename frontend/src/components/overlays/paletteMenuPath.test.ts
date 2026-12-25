// A row's "▸" path must be a place the menus really list the command.

import { describe, expect, it } from "vitest";

import { buildAppActions } from "../../appCommands";
import { mergeSearchable } from "../../commands/hookCommandDocs";
import { useApp } from "../../store/useApp";
import { TREE_PATHS } from "../Shell/menuPaths";
import { menuPaths } from "./paletteMenuPath";

describe("palette menu paths", () => {
  const actions = mergeSearchable(buildAppActions(useApp.getState), []);
  const paths = menuPaths(actions);

  it("gives a palette-only command its menu's name alone", () => {
    // A palette-only command the tree still lists (one Normalize row) has a real place.
    const only = actions.filter((a) => a.paletteOnly && !TREE_PATHS.has(a.id));
    expect(only.length).toBeGreaterThan(5);
    for (const a of only) expect(paths.get(a.id), a.id).not.toContain("▸");
  });

  it("gives a command listed in a flyout the trail to it", () => {
    expect([...paths.values()].filter((p) => p.includes("▸")).length).toBeGreaterThan(50);
  });
});
