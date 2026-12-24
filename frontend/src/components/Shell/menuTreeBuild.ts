// Builds one menu from its tree (appMenuPlacement.ts MENU_TREE): resolves each
// id against the live registry, drops what is not registered (a hook command
// whose host is not mounted), and tidies separators, headers and empty flyouts.
import type { ContextMenuItem } from "../overlays/ContextMenu";
import { hasDesktopShell } from "../../lib/desktopBridge";
import { recordMenuUse } from "../../lib/menuRecents";
import { menuState } from "../../commands/menuState";
import { runAction, type Action } from "../../store/commands";
import { BROWSER_RESERVED, MENU_SHORTCUT } from "./appMenuPlacement";
import { TREE_PATHS } from "./menuPaths";
import { type MenuEntry } from "./menuTree";

export type LeafItem = Extract<ContextMenuItem, { run: () => void }>;

function value<T>(input: T | (() => T) | undefined): T | undefined {
  return typeof input === "function" ? (input as () => T)() : input;
}

/** `title` followed by `note` as one more sentence. */
function withNote(title: string | undefined, note: string): string {
  return `${title ? title.replace(/[.!?]?$/, ". ") : ""}${note}`;
}

export function leaf(action: Action, shortcut: string | undefined, menu?: string): LeafItem {
  const disabled = value(action.disabled) ?? false;
  const reason = value(action.disabledReason);
  const state = menuState(action.id);
  const check = state && "check" in state ? state.check : undefined;
  return {
    label: check?.label ?? (action.labelFn ? action.labelFn() : action.label),
    run: () => {
      if (menu && !action.danger && !action.perEntity) recordMenuUse(menu, action.id); // the menu's recent commands
      runAction(action);
    },
    checked: check ? check.checked : value(action.checked),
    disabled,
    danger: action.danger,
    title: disabled && reason ? reason : action.description,
    shortcutLabel: shortcut,
  };
}

/** `leaf` with everything a listed row carries: its one chord (none for one a
 *  browser tab never delivers) and the tooltip's caveats. */
export function menuLeaf(action: Action, menu: string, formatShortcut: (shortcut: string) => string): LeafItem {
  const chord = MENU_SHORTCUT[action.id] ?? action.shortcut;
  const shown = chord ? formatShortcut(chord) : undefined;
  const reserved = shown !== undefined && !hasDesktopShell() && BROWSER_RESERVED.has(action.id);
  const item = leaf(action, reserved ? undefined : shown, menu);
  if (reserved) item.title = withNote(item.title, `${shown} works in the desktop app only: browsers reserve it.`);
  // A bare-letter shortcut (F, Y, P, A, ?) is ignored while a text field has focus (UX menus audit N18).
  if (!item.disabled && action.shortcut && /^[A-Za-z?]$/.test(action.shortcut)) {
    item.title = withNote(item.title, "The bare-key shortcut works when no text field has focus.");
  }
  return item;
}

/** What a menu lists for one command: its row, or the radio group that stands
 *  for it (commands/menuState.ts), gated by the command's own disabled state. */
function stateRows(action: Action, menu: string, formatShortcut: (shortcut: string) => string): ContextMenuItem[] {
  const state = menuState(action.id, action.shortcut ? formatShortcut(action.shortcut) : undefined);
  if (!state || !("rows" in state)) return [menuLeaf(action, menu, formatShortcut)];
  const disabled = value(action.disabled) ?? false;
  const reason = value(action.disabledReason);
  return state.rows.map((it) => ("label" in it ? { ...it, disabled, ...(disabled ? { title: reason } : {}) } : it));
}

const isRule = (i: ContextMenuItem): boolean => "separator" in i;
const isHeading = (i: ContextMenuItem): boolean => "header" in i;

/** No leading, trailing or doubled separator, and no header without a row under it. */
export function tidy(items: readonly ContextMenuItem[]): ContextMenuItem[] {
  const headed = items.filter((it, i) => !isHeading(it) || (i + 1 < items.length && !isHeading(items[i + 1]!) && !isRule(items[i + 1]!)));
  const out: ContextMenuItem[] = [];
  for (const it of headed) {
    if (isRule(it) && (out.length === 0 || isRule(out[out.length - 1]!))) continue;
    out.push(it);
  }
  while (out.length && isRule(out[out.length - 1]!)) out.pop();
  return out;
}

export function buildTreeMenu(
  menu: string,
  entries: readonly MenuEntry[],
  actions: readonly Action[],
  formatShortcut: (shortcut: string) => string,
  generated: Readonly<Record<"openRecent" | "history" | "analyzeRecent" | "windows", (actions: readonly Action[]) => ContextMenuItem[]>>,
): { items: ContextMenuItem[]; listed: Map<string, Action> } {
  const byId = new Map(actions.map((a) => [a.id, a]));
  const listed = new Map<string, Action>(); // what this menu lists (its recent commands draw from it)
  const row = (action: Action | undefined, as?: string): ContextMenuItem[] => {
    if (!action || value(action.hidden)) return []; // `hidden`: this computer can never run it
    if (!action.danger && !action.perEntity && !menuState(action.id)) listed.set(action.id, action);
    const made = stateRows(action, menu, formatShortcut);
    return as ? made.map((it) => ("radio" in it ? it : { ...it, label: as })) : made;
  };
  const build = (list: readonly MenuEntry[]): ContextMenuItem[] =>
    tidy(list.flatMap((e): ContextMenuItem[] => {
      if (e === "-") return [{ separator: true }];
      if (typeof e === "string") {
        if (!e.endsWith("*")) return row(byId.get(e));
        return actions.filter((a) => a.id.startsWith(e.slice(0, -1))).flatMap((a) => row(a));
      }
      if ("id" in e) return row(byId.get(e.id), e.as);
      if ("any" in e) {
        const found = e.any.flatMap((id) => byId.get(id) ?? []);
        return row(found.find((a) => value(a.disabled) !== true) ?? found[found.length - 1], e.as);
      }
      if ("first" in e) return row(e.first.flatMap((id) => byId.get(id) ?? [])[0]);
      if ("header" in e) return [{ header: e.header }];
      if ("rows" in e) return generated[e.rows](actions);
      const submenu = build(e.items);
      return submenu.length ? [{ label: e.flyout, submenu }] : [];
    }));
  // A command the tree does not name yet still shows, after the tree's rows: a
  // new command is never lost (menuTree.test.ts then asks for it to be placed).
  const unlisted = actions
    .filter((a) => a.group === menu && !a.paletteOnly && !a.perEntity && !TREE_PATHS.has(a.id))
    .flatMap((a) => row(a));
  return { items: tidy([...build(entries), { separator: true }, ...unlisted]), listed };
}
