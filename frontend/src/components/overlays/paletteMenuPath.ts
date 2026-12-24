// Where each command sits in the menus ("Analyze ▸ Fit"), read from the menu
// model itself so the palette follows every menu move without a second table.
// Each command is built with its id as its live menu label; walking the built
// menus then gives the flyout trail above each id.

import { buildAppMenuItems } from "../Shell/appMenuModel";
import { menuHome } from "../Shell/appMenuPlacement";
import type { ContextMenuItem } from "./contextMenuTypes";
import type { Action } from "../../store/commands";

const MARK = "\u0000";
const SEP = " ▸ ";

export function menuPaths(actions: readonly Action[]): Map<string, string> {
  const listed = actions.filter((a) => !a.paletteOnly && !a.perEntity && !a.id.startsWith("ctx."));
  const probes = listed.map((a) => ({ ...a, labelFn: () => MARK + a.id, disabled: false, checked: undefined }));
  const trails = new Map<string, string[]>();
  const walk = (items: readonly ContextMenuItem[], trail: string[]) => {
    for (const it of items) {
      if ("submenu" in it) walk(it.submenu, [...trail, it.label]);
      else if ("run" in it && it.label.startsWith(MARK)) {
        const id = it.label.slice(MARK.length);
        // The longest trail wins: a root row is often a second entry to a flyout one.
        if (trail.length > (trails.get(id)?.length ?? 0)) trails.set(id, trail);
      }
    }
  };
  for (const group of new Set(listed.map((a) => menuHome(a.id, a.group)))) {
    walk(buildAppMenuItems(group, probes, (s) => s), [group]);
  }
  const out = new Map<string, string>();
  for (const a of actions) {
    const home = a.id.startsWith("ctx.") ? a.group : menuHome(a.id, a.group);
    // Not in the menus (palette-only): name the menu alone, never a path that does not exist.
    out.set(a.id, trails.get(a.id)?.join(SEP) ?? home);
  }
  return out;
}
