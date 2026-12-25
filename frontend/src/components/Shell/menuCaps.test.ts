// Menu size caps (GUI_REDESIGN_PLAN 2): at most 16 rows in a menu, 14 in a
// flyout. They replace a pixel-height assertion, which decided where commands
// could live. Rows never shrink: a long menu scrolls (PopupBox, FlyoutBox;
// e2e/specs/menu-fit.spec.ts holds every one inside the window).
//
// A group header is not a row: it cannot be picked, and the plan's menu tree
// prints headers beside its rows. It does take a line, so a second cap counts
// rows and headers together and a menu cannot grow by headers unnoticed.
//
import { renderHook } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { buildAppActions } from "../../appCommands";
import { useProjectLockCommands } from "../../commands/projectLockCommands";
import { useRecentProjectsCommands } from "../../commands/recentProjectsCommands";
import { useRelinkCommands } from "../../commands/relinkCommands";
import { useWorkbookTransferCommands } from "../../commands/workbookTransferCommands";
import type { Dataset } from "../../lib/types";
import { mergeCommands, useCommands } from "../../store/commands";
import { useApp } from "../../store/useApp";
import { useHistoryCommands } from "../history/useHistoryCommands";
import { useWindowCommands } from "../windows/useWindowCommands";
import type { ContextMenuItem } from "../overlays/ContextMenu";
import { layoutCommands } from "../workshops/windowlayout/useLayoutCommands";
import { buildAppMenuItems } from "./appMenuModel";

const ROOT_CAP = 16;
const FLYOUT_CAP = 14;
/** Rows plus headers in one list: today's longest, so raise it only on purpose. */
const LINE_CAP = 17;
const MENUS = ["File", "Edit", "Data", "Plot", "Analyze", "View", "Window", "Help"];
const ds = { id: "d1", name: "a.csv", data: { time: [0, 1], values: [[1, 2], [2, 3]], labels: ["A", "B"], units: ["", ""], metadata: {} } } as unknown as Dataset;

// The hooks Stage and the window layout publish commands through; MenuBar merges them into the registry.
beforeAll(() => {
  renderHook(() => {
    useWindowCommands();
    useHistoryCommands();
    useRelinkCommands();
    useProjectLockCommands();
    useRecentProjectsCommands();
    useWorkbookTransferCommands();
  });
});

/** Every list of every menu, named by its path, with its row count (separators are not rows). */
function sizes(): [string, number, boolean, number][] {
  useApp.setState({ datasets: [ds], activeId: "d1", plotWindows: [] }); // the open-windows list is data, not menu structure
  const published = [...useCommands.getState().menuCommands, ...layoutCommands()];
  // Rows a platform hides (desktop app, Origin on Windows, a held project lock) are counted: the largest menu that ships.
  const actions = mergeCommands(buildAppActions(useApp.getState), published).map((a) => ({ ...a, hidden: false }));
  const out: [string, number, boolean, number][] = [];
  const visit = (path: string, items: ContextMenuItem[], root: boolean) => {
    const lines = items.filter((i) => !("separator" in i));
    out.push([path, lines.filter((i) => !("header" in i)).length, root, lines.length]);
    for (const i of items) if ("submenu" in i) visit(`${path} > ${i.label}`, i.submenu, false);
  };
  for (const m of MENUS) visit(m, buildAppMenuItems(m, actions, (s) => s), true);
  return out;
}

describe("menu row caps", () => {
  it(`holds menus to ${ROOT_CAP} rows and flyouts to ${FLYOUT_CAP}`, () => {
    const over = sizes().filter(([, n, root]) => n > (root ? ROOT_CAP : FLYOUT_CAP));
    expect(over.map(([path, n]) => `${path}: ${n}`)).toEqual([]);
  });

  it(`holds every list to ${LINE_CAP} lines, headers included`, () => {
    const over = sizes().filter(([, , , lines]) => lines > LINE_CAP);
    expect(over.map(([path, , , lines]) => `${path}: ${lines}`)).toEqual([]);
  });

  it("measures the hook-published commands too", () => {
    expect(new Map(sizes().map(([path, n]) => [path, n])).get("Window > This window")).toBeGreaterThan(8);
  });
});
