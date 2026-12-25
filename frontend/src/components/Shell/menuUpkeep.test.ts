import { beforeEach, describe, expect, it } from "vitest";

import type { Action } from "../../store/commands";
import { useRecentProjects } from "../../store/recentProjects";
import { useApp } from "../../store/useApp";
import { layoutCommands } from "../workshops/windowlayout/useLayoutCommands";
import type { ContextMenuItem } from "../overlays/ContextMenu";
import { buildAppMenuItems } from "./appMenuModel";
import { registry } from "./menuTestKit.testkit";

const AT = "2026-01-01T00:00:00.000Z";
const project: Action = { id: "recent-project-/p/a.dwk", group: "File", label: "Open recent project: a.dwk", run: () => {} };

const rows = (items: ContextMenuItem[], label: string): ContextMenuItem[] => {
  const found = items.find((i) => "label" in i && i.label === label);
  return found && "submenu" in found ? (found.submenu ?? []) : [];
};
const labels = (items: ContextMenuItem[]) => items.flatMap((i) => ("label" in i ? [i.label] : []));
const openRecent = () => rows(buildAppMenuItems("File", [project], (s) => s), "Open recent");
const pick = (items: ContextMenuItem[], label: string): void => {
  const row = items.find((i) => "label" in i && i.label === label);
  if (row && "run" in row) row.run?.();
};

describe("File > Open recent upkeep covers projects and data files", () => {
  beforeEach(() => {
    useApp.setState({ recent: [] });
    useRecentProjects.setState({ recentProjects: [{ name: "a.dwk", path: "/p/a.dwk", at: AT }] });
  });

  it("offers it when only projects are listed, and clears them", () => {
    const menu = openRecent();
    expect(labels(rows(menu, "Remove from list"))).toEqual(["a.dwk"]);
    pick(menu, "Clear recent");
    expect(useRecentProjects.getState().recentProjects).toEqual([]);
  });

  it("Clear recent empties both lists, and Remove from list drops one project", () => {
    useApp.setState({ recent: [{ name: "d.csv", size: 1, at: AT }] });
    pick(openRecent(), "Clear recent");
    expect(useApp.getState().recent).toEqual([]);
    expect(useRecentProjects.getState().recentProjects).toEqual([]);

    useRecentProjects.setState({ recentProjects: [{ name: "a.dwk", path: "/p/a.dwk", at: AT }] });
    pick(rows(openRecent(), "Remove from list"), "a.dwk");
    expect(useRecentProjects.getState().recentProjects).toEqual([]);
  });
});

describe("View's panel rows show what is open", () => {
  it.each(["data", "analysis"] as const)("%s panel is a check row", (kind) => {
    const checked = () => {
      const c = layoutCommands().find((x) => x.id === `layout-toggle-${kind}`)!.checked;
      return typeof c === "function" ? c() : c;
    };
    useApp.setState({ windowLayout: null });
    expect(checked()).toBe(false);
    useApp.setState({ windowLayout: { placements: { [kind]: { open: true } } } as never });
    expect(checked()).toBe(true);
    useApp.setState({ windowLayout: null });
  });
});

describe("Edit rows name what they act on", () => {
  // They act on Library datasets whatever has focus, so the label has to say so.
  it.each([
    ["select-all-datasets", "Select all datasets"],
    ["duplicate", "Duplicate dataset"],
    ["rename-dataset", "Rename dataset…"],
  ])("%s reads %s", (id, label) => {
    expect(registry().find((c) => c.id === id)?.label).toBe(label);
  });
});
