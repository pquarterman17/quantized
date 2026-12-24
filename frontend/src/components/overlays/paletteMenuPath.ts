// Where each command sits in the menus ("Analyze ▸ Fit"), read from the menu
// tree (components/Shell/menuTree.ts) so the palette follows every menu move
// without a second table.

import { menuPath } from "../Shell/menuPaths";
import type { Action } from "../../store/commands";

/** id -> the menu trail; a command no menu lists gets its menu's name alone. */
export function menuPaths(actions: readonly Action[]): Map<string, string> {
  return new Map(actions.map((a) => [a.id, a.id.startsWith("ctx.") ? a.group : menuPath(a.id, a.group)]));
}
