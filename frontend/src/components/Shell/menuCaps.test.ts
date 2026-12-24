// Menu size caps (GUI_REDESIGN_PLAN 2): at most 16 rows in a menu, 14 in a
// flyout. They replace a pixel-height assertion, which decided where commands
// could live. Rows never shrink: a long menu scrolls (PopupBox, FlyoutBox;
// e2e/specs/menu-fit.spec.ts holds every one inside the window).
//
// The pins are the lists already over the cap; the plan's per-menu regrouping
// (step 3.2) empties them. A pin only moves DOWN.

import { describe, expect, it } from "vitest";

import { buildAppActions } from "../../appCommands";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import type { ContextMenuItem } from "../overlays/ContextMenu";
import { layoutCommands } from "../workshops/windowlayout/useLayoutCommands";
import { buildAppMenuItems } from "./appMenuModel";

const ROOT_CAP = 16;
const FLYOUT_CAP = 14;
const PINS: Readonly<Record<string, number>> = { "File > Export": 19, "Plot > Create": 16 };
const MENUS = ["File", "Edit", "Data", "Plot", "Insert", "Analyze", "Tools", "View", "Window", "Help"];
const ds = { id: "d1", name: "a.csv", data: { time: [0, 1], values: [[1, 2], [2, 3]], labels: ["A", "B"], units: ["", ""], metadata: {} } } as unknown as Dataset;

/** Every list of every menu, named by its path, with its row count (separators are not rows). */
function sizes(): [string, number, boolean][] {
  useApp.setState({ datasets: [ds], activeId: "d1", plotWindows: [] }); // the open-windows list is data, not menu structure
  const actions = [...buildAppActions(useApp.getState), ...layoutCommands()];
  const out: [string, number, boolean][] = [];
  const visit = (path: string, items: ContextMenuItem[], root: boolean) => {
    out.push([path, items.filter((i) => !("separator" in i)).length, root]);
    for (const i of items) if ("submenu" in i) visit(`${path} > ${i.label}`, i.submenu, false);
  };
  for (const m of MENUS) visit(m, buildAppMenuItems(m, actions, (s) => s), true);
  return out;
}

describe("menu row caps", () => {
  it(`holds menus to ${ROOT_CAP} rows and flyouts to ${FLYOUT_CAP}`, () => {
    const over = sizes().filter(([path, n, root]) => n > (PINS[path] ?? (root ? ROOT_CAP : FLYOUT_CAP)));
    expect(over.map(([path, n]) => `${path}: ${n}`)).toEqual([]);
  });

  it("every pin is still needed, at its current size", () => {
    const at = new Map(sizes().map(([path, n]) => [path, n]));
    for (const [path, pin] of Object.entries(PINS)) {
      expect(at.get(path), path).toBe(pin);
      expect(pin, path).toBeGreaterThan(FLYOUT_CAP);
    }
  });
});
