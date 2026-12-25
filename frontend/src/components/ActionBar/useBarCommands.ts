// The bar runs the app's own commands: name, description, shortcut, whether it applies and why not all come from the
// command registry (the curated list the menus use, plus what hooks publish), so the bar never says something else.
// Until the curated list's chunk is in, a control shows its fallback name and waits.

import { useEffect, useMemo, useState } from "react";

import { formatShortcut, isMacPlatform } from "../../lib/shortcutFormat";
import { onDemand } from "../../lib/onDemand";
import { runAction, useCommands, type Action } from "../../store/commands";
import { toast } from "../../store/toasts";
import { useApp } from "../../store/useApp";
import type { ContextMenuItem } from "../overlays/contextMenuTypes";
import type { BarButtonSpec } from "./barTypes";

const registry = onDemand(() => import("../../appCommands"));
const own = <T,>(v: T | (() => T) | undefined): T | undefined => (typeof v === "function" ? (v as () => T)() : v);

/** Why a command cannot run now, or null. */
export const offReason = (a: Action): string | null => (own(a.disabled) === true ? (own(a.disabledReason) ?? "Not available right now") : null);
export const shortcutText = (keys: string | undefined): string | undefined => (keys ? formatShortcut(keys, isMacPlatform()) : undefined);

/** A command as a menu row: its name, state, shortcut and reason. */
export function commandItem(a: Action, label = a.label): ContextMenuItem {
  const off = offReason(a);
  return { label, run: () => runAction(a), checked: own(a.checked), disabled: off !== null, title: off ?? undefined, shortcutLabel: shortcutText(a.shortcut) };
}

export interface BarCommands {
  find: (id: string) => Action | undefined;
  /** The menu rows of these commands, in this order; an unknown id is left out. */
  items: (ids: readonly string[]) => ContextMenuItem[];
  /** A button that runs a command. `off` (the bar's own reason) comes before the command's. */
  button: (id: string, fallback: string, extra: Partial<BarButtonSpec> & { off?: string | null }) => BarButtonSpec;
}

export function useBarCommands(): BarCommands {
  const published = useCommands((s) => s.menuCommands);
  const [curated, setCurated] = useState<readonly Action[]>([]);
  useEffect(() => {
    let on = true;
    registry.core().then((m) => on && setCurated(m.buildAppActions(useApp.getState)), () => toast("Could not load the toolbar's commands. Reload to try again.", "danger"));
    return () => { on = false; };
  }, []);
  return useMemo(() => {
    const byId = new Map([...published, ...curated].map((a) => [a.id, a]));
    const find = (id: string) => byId.get(id);
    return {
      find,
      items: (ids) => ids.map(find).filter((a): a is Action => a !== undefined).map((a) => commandItem(a)),
      button: (id, fallback, extra) => {
        const a = find(id);
        return {
          type: "button", id, name: a?.label ?? fallback, desc: a?.description, shortcut: shortcutText(a?.shortcut),
          run: () => { if (a) runAction(a); }, ...extra, off: extra.off ?? (a ? offReason(a) : "Still loading, try again in a moment"),
        };
      },
    };
  }, [published, curated]);
}

/** The store values the commands' own `disabled` rules read: a change re-renders the bar, so no button shows an old state. */
export const commandState = (s: ReturnType<typeof useApp.getState>): string =>
  [s.activeId, s.datasets.length, s.selectedIds.length, s.history.length, s.future.length, s.viewHistory.length, s.viewFuture.length, s.focusedWindowId].join("|");
