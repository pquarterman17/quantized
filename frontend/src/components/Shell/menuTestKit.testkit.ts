// Shared by the menu tests: the registry as the app builds it (hook commands
// included) and a finder that looks a command's row up wherever it is listed.
import { renderHook } from "@testing-library/react";

import { buildAppActions } from "../../appCommands";
import { useProjectLockCommands } from "../../commands/projectLockCommands";
import { useRelinkCommands } from "../../commands/relinkCommands";
import { useWorkbookTransferCommands } from "../../commands/workbookTransferCommands";
import { mergeSearchable } from "../../commands/hookCommandDocs";
import { menuState } from "../../commands/menuState";
import { formatShortcut } from "../../lib/shortcuts";
import { useCommands, type Action } from "../../store/commands";
import { useApp } from "../../store/useApp";
import { useHistoryCommands } from "../history/useHistoryCommands";
import type { ContextMenuItem } from "../overlays/ContextMenu";
import { useWindowCommands } from "../windows/useWindowCommands";
import { useLayoutCommands } from "../workshops/windowlayout/useLayoutCommands";
import { buildAppMenuItems } from "./appMenuModel";
import { MENU_TREE, type MenuEntry } from "./menuTree";

export const MENUS = ["File", "Edit", "Data", "Plot", "Analyze", "View", "Window", "Help"] as const;
export const fmt = (s: string): string => formatShortcut(s, false);

export function registry(): Action[] {
  renderHook(() => {
    useWindowCommands();
    useHistoryCommands();
    useRelinkCommands();
    useProjectLockCommands();
    useWorkbookTransferCommands();
    useLayoutCommands();
  });
  return mergeSearchable(buildAppActions(useApp.getState), useCommands.getState().menuCommands);
}

export type Row = { label: string; shortcutLabel?: string; disabled?: boolean; title?: string; checked?: boolean; submenu?: ContextMenuItem[]; run?: () => void };
export const rows = (items: ContextMenuItem[]): Row[] => items.filter((i): i is ContextMenuItem & Row => "label" in i);
export function walk(items: ContextMenuItem[], out: Row[] = []): Row[] {
  for (const r of rows(items)) {
    out.push(r);
    if (r.submenu) walk(r.submenu, out);
  }
  return out;
}

export const menuOf = (group: string, all: Action[]): ContextMenuItem[] => buildAppMenuItems(group, all, fmt);

/** The shorter name a flyout gives command `id`, if it gives one. */
function shortName(id: string, entries: readonly MenuEntry[] = Object.values(MENU_TREE).flat()): string | undefined {
  for (const e of entries) {
    if (typeof e === "string") continue;
    if ("id" in e && e.id === id) return e.as;
    if ("any" in e && e.any.includes(id)) return e.as;
    const inner = "flyout" in e ? shortName(id, e.items) : undefined;
    if (inner) return inner;
  }
  return undefined;
}

/** The menu row of the command labelled `label`, in whichever menu lists it. */
export function findRow(all: Action[], label: string): Row | undefined {
  const action = all.find((a) => a.label === label);
  // A toggle's menu row is a check row named for the thing (commands/menuState.ts).
  const state = action && menuState(action.id);
  const check = state && "check" in state ? state.check.label : label;
  const names = new Set([label, ...(action ? [action.labelFn?.() ?? label, shortName(action.id) ?? label, check] : [])]);
  return MENUS.flatMap((g) => walk(menuOf(g, all))).find((r) => names.has(r.label));
}

/** A menu as indented text, for the tree snapshots. */
export function outline(items: ContextMenuItem[], depth = 0): string {
  const pad = "  ".repeat(depth);
  return items
    .map((i) => {
      if ("separator" in i) return `${pad}---`;
      if ("header" in i) return `${pad}[${i.header}]`;
      if ("swatches" in i) return `${pad}(swatches)`;
      return "submenu" in i && i.submenu.length ? `${pad}${i.label} >\n${outline(i.submenu, depth + 1)}` : `${pad}${i.label}`;
    })
    .join("\n");
}
