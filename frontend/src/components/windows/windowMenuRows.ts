// The rows both window menus have, so they cannot drift apart: the classic title bar's (WindowTitleMenu.tsx) and the
// window layout's (workshops/windowlayout/windowMenuItems.ts). Each is a choice that shows the current value.

import type { PlotWindow } from "../../lib/plotview";
import type { Dataset } from "../../lib/types";
import { choice, submenuItem } from "../Library/rowMenuGroups";
import type { ContextMenuItem } from "../overlays/contextMenuTypes";
import { setWindowBackground, setWindowLink } from "./windowMenu";

const GROUPS = [null, 1, 2, 3] as const;
const BACKGROUNDS = [["theme", "Theme"], ["light", "Light"], ["dark", "Dark"]] as const;

export const changeDataRows = (win: PlotWindow, datasets: readonly Dataset[], rebind: (id: string) => void): ContextMenuItem[] =>
  submenuItem("Change data", datasets.map((d) => choice(d.name, d.id === win.datasetId, () => rebind(d.id))));

/** Link group (graphs) and background (graphs and snapshots); a worksheet or map window has neither. */
export function windowLookRows(win: PlotWindow): ContextMenuItem[] {
  const group = win.linkGroup ?? null;
  return [
    ...(win.kind === "plot" ? submenuItem("Link group", GROUPS.map((g) => choice(g === null ? "None" : `Group ${g}`, g === group, () => setWindowLink(win.id, g)))) : []),
    ...(win.kind === "plot" || win.kind === "snapshot" ? submenuItem("Background", BACKGROUNDS.map(([v, label]) => choice(label, v === win.bg, () => setWindowBackground(win.id, v)))) : []),
  ];
}
