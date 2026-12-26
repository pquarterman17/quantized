// "Enabled means it works now" (GUI_REDESIGN_PLAN principle 3): the commands
// the review found enabled but failing after the click are off with a reason,
// on again once they can act, and platform-impossible rows are left out.

import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { buildAppActions } from "../appCommands";
import { buildAppMenuItems } from "../components/Shell/appMenuModel";
import type { ContextMenuItem } from "../components/overlays/ContextMenu";
import { layoutCommands } from "../components/workshops/windowlayout/useLayoutCommands";
import { formatCopied } from "../lib/formatCopied";
import type { Dataset } from "../lib/types";
import { useCommands, type Action } from "../store/commands";
import { useProjectLock } from "../store/projectLock";
import { useApp } from "../store/useApp";
import { useProjectLockCommands } from "./projectLockCommands";
import { useRelinkCommands } from "./relinkCommands";

const ds = { id: "d1", name: "a.csv", data: { time: [0, 1, 2], values: [[1, 4], [2, 5], [3, 6]], labels: ["A", "B"], units: ["", ""], metadata: {} } } as unknown as Dataset;
const value = <T,>(v: T | (() => T) | undefined): T | undefined => (typeof v === "function" ? (v as () => T)() : v);

function all(): Action[] {
  renderHook(() => {
    useRelinkCommands();
    useProjectLockCommands();
  });
  return [...buildAppActions(useApp.getState), ...useCommands.getState().menuCommands, ...layoutCommands()];
}
const byId = (id: string) => all().find((a) => a.id === id)!;
const off = (id: string) => value(byId(id).disabled) === true;

/** The ids that failed or did nothing after the click, with nothing loaded. */
const NEEDS_SOMETHING = [
  "signal-normalize-peak", "signal-normalize-reference", "browse-column-next", "browse-column-prev", "browse-sheet-next", "browse-sheet-prev",
  "arrange-panels", "arrange-panels-grid", "show-formulas", "resample", "combine-scans", "meta-factors", "named-ranges", "insert-sheet-graph",
  "layout-dock-all", "layout-float-all", "layout-tile-all", "relink-sources", "save-workspace", "save-workspace-quick",
  "export-animation", "graph-browser", "pick-points", "reopen-last-dialog", "repeat-last-action", "paste-format",
];

beforeEach(() => useApp.setState({ datasets: [], activeId: null, plotWindows: [], editableFigures: [] }));
afterEach(() => {
  formatCopied.current = false;
  useProjectLock.setState({ status: "unlocked" } as never);
});

describe("enabled means it works now", () => {
  it.each(NEEDS_SOMETHING)("%s is off, with a reason, with nothing loaded", (id) => {
    expect(off(id)).toBe(true);
    expect(value(byId(id).disabledReason)).toBeTruthy();
  });

  it("comes on once there is something to act on", () => {
    useApp.setState({ datasets: [ds], activeId: "d1" });
    for (const id of ["signal-normalize-peak", "resample", "named-ranges", "save-workspace", "graph-browser", "browse-column-next"]) {
      expect(off(id), id).toBe(false);
    }
    // One sheet: there is no other sheet to step to, and the row says so.
    expect(value(byId("browse-sheet-next").disabledReason)).toContain("No other sheet");
  });

  it("Find in project opens with nothing loaded: its folder search needs no data", () => {
    expect(off("find-in-project")).toBe(false);
    const row = JSON.stringify(buildAppMenuItems("Edit", all(), (s) => s));
    expect(row).toContain("Find in project");
    byId("find-in-project").run();
    expect(useApp.getState().searchOpen).toBe(true);
    useApp.getState().setSearchOpen(false);
  });

  it.each(["save-workspace", "save-workspace-quick"])("%s stays on with no dataset while there is a project to write", (id) => {
    for (const state of [{ reports: [{ id: "r" }] }, { folders: [{ id: "f" }] }, { projectDirty: true }, { currentProject: { path: "/p/a.dwk" } }]) {
      useApp.setState(state as never);
      expect(off(id), JSON.stringify(state)).toBe(false);
      useApp.setState({ reports: [], folders: [], projectDirty: false, currentProject: null });
    }
    expect(off(id)).toBe(true);
  });

  it("window arranging follows what is on screen, not the dataset count", () => {
    const open = { open: true, slot: null };
    const floating = { ...useApp.getState(), layoutMode: "windows" as const };
    const layout = (slot: "left" | null, z: string[]) => ({ placements: { data: { ...open, slot } }, stacks: { left: slot ? ["data"] : [] }, z });
    // No dataset, but a report keeps the desk drawn: a docked window can float, a floating one can dock or tile.
    useApp.setState({ ...floating, datasets: [], reports: [{ id: "r" }], windowLayout: layout("left", []) } as never);
    expect(off("layout-float-all")).toBe(false);
    useApp.setState({ windowLayout: layout(null, ["data"]) } as never);
    expect(off("layout-dock-all")).toBe(false);
    expect(off("layout-tile-all")).toBe(false); // one floating window still moves to the center
    // The empty project draws no floating window: docking one brings it into view.
    useApp.setState({ reports: [] });
    expect(off("layout-dock-all")).toBe(false);
    expect(off("layout-float-all")).toBe(true);
    useApp.setState({ windowLayout: null, layoutMode: "classic" });
  });

  it("dock all stays on while docked windows are out of their places (Tile all grid, a moved panel)", () => {
    const at = (slot: "centre" | "right" | "left", order = 0, share = 1) => ({ open: true, slot, lastSlot: slot, order, share });
    const layout = (data: ReturnType<typeof at>, centre: "row" | "grid") => ({ v: 1, placements: { data }, z: [], edges: { left: 0, right: 0, bottom: 0 }, centre });
    useApp.setState({ layoutMode: "windows", datasets: [ds], activeId: "d1", windowLayout: layout(at("right"), "row") } as never);
    expect(value(byId("layout-dock-all").disabledReason)).toBe("Every window is already docked in its place");
    useApp.setState({ windowLayout: layout(at("centre"), "grid") } as never); // what Tile all leaves
    expect(off("layout-dock-all")).toBe(false);
    useApp.setState({ windowLayout: layout(at("left"), "row") } as never);
    expect(off("layout-dock-all")).toBe(false);
    byId("layout-dock-all").run();
    expect(off("layout-dock-all")).toBe(true);
    useApp.setState({ windowLayout: null, layoutMode: "classic" });
  });

  it("paste format waits for a copy", () => {
    useApp.setState({ datasets: [ds], activeId: "d1" });
    expect(value(byId("paste-format").disabledReason)).toBe("Copy a graph's format first");
    formatCopied.current = true;
    expect(off("paste-format")).toBe(false);
  });

  it("relink comes on for a dataset that records its source file", () => {
    useApp.setState({ datasets: [{ ...ds, source: { path: "/x/a.csv" } } as unknown as Dataset], activeId: "d1" });
    expect(off("relink-sources")).toBe(false);
  });
});

describe("rows the platform can never serve are left out of the menus", () => {
  const labels = (items: ContextMenuItem[]): string[] => items.flatMap((i) => ("label" in i ? [i.label, ...("submenu" in i ? labels(i.submenu) : [])] : []));
  const file = () => labels(buildAppMenuItems("File", all(), (s) => s));

  it("in a browser with no lock: no Pack project, Take over, Open as copy or Send to Origin", () => {
    const shown = file();
    for (const l of ["Pack project…", "Take over editing", "Open as copy", "Send to Origin (COM)…"]) expect(shown).not.toContain(l);
    expect(shown).toContain("Relink sources…");
  });

  it("shows the lock commands while another instance holds the lock", () => {
    useProjectLock.setState({ status: "held-by-other-live", record: { instanceId: "other" } } as never);
    expect(file()).toEqual(expect.arrayContaining(["Take over editing", "Open as copy"]));
    // A lock that could not be read names nobody to take over from.
    useProjectLock.setState({ status: "held-by-other-live", record: null } as never);
    expect(file()).toContain("Open as copy");
    expect(file()).not.toContain("Take over editing");
  });
});
