// The rows of the plot toolbar's "Export as" menu: the app's own commands, so
// their names, state and reasons match the menu bar. Lazy: built on the press.

import { buildAppActions } from "../../appCommands";
import { useApp } from "../../store/useApp";
import { commandItem } from "../ActionBar/useBarCommands";
import type { ContextMenuItem } from "../overlays/contextMenuTypes";

export function exportAsItems(): ContextMenuItem[] {
  const all = new Map(buildAppActions(useApp.getState).map((a) => [a.id, a]));
  const row = (id: string, label?: string): ContextMenuItem[] => {
    const a = all.get(id);
    return a ? [commandItem(a, label ?? a.labelFn?.() ?? a.label)] : [];
  };
  return [
    ...row("export-figure"), ...row("export-figure-again"), { separator: true },
    ...["pdf", "svg", "png"].flatMap((f) => row(`export-${f}`, `As ${f.toUpperCase()}…`)), { separator: true },
    ...row("export-data"), ...row("figure-page"), ...row("send-figure-to-report"),
  ];
}
