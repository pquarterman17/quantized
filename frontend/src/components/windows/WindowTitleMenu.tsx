// The plot window title bar's right-click menu (GUI_REDESIGN_PLAN section 5),
// moved out of WindowTitleButtons so it (and the `windowMenu` action registry
// behind it) loads on the first right-click instead of with every window frame.
// WindowTitleButtons still owns WHEN it opens. Link group and background are
// choices that show the current value; the title-bar buttons still cycle them.

import { buildMenuItems } from "../../lib/contextActions";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import type { PlotBg, PlotWindow } from "../../lib/plotview";
import type { Slot } from "../../lib/windowLayout/types";
import { useApp } from "../../store/useApp";
import { useWindowsStore } from "../../store/hooks/useWindowsStore";
import { joinGroups, submenuItem } from "../Library/rowMenuGroups";
import ContextMenu, { type ContextMenuItem } from "../overlays/ContextMenu";
import { windowCloseAction, windowCoreActions, type WindowActionTarget } from "./windowMenu";

const DOCKS: readonly (readonly [Slot, string])[] = [["centre", "Center"], ["left", "Left"], ["bottom", "Bottom"], ["right", "Right"]];
const LINK_GROUPS = [null, 1, 2, 3] as const;
const BACKGROUNDS: readonly (readonly [PlotBg, string])[] = [["theme", "Theme"], ["light", "Light"], ["dark", "Dark"]];

export default function WindowTitleMenu({
  win,
  x,
  y,
  canRebind,
  onClose,
}: {
  win: PlotWindow;
  x: number;
  y: number;
  /** The ⇄ button's own eligibility, so both paths offer the same data. */
  canRebind: boolean;
  onClose: () => void;
}) {
  const datasets = useApp((s) => s.datasets);
  const windowsMode = useApp((s) => s.layoutMode === "windows");
  const rebindWindow = useWindowsStore((s) => s.rebindWindow);
  const toggleMaximize = useWindowsStore((s) => s.toggleMaximizeWindow);
  const setBg = useWindowsStore((s) => s.setWindowBg);
  const target: WindowActionTarget = { win };
  const core = (...ids: string[]) => ids.flatMap((id) => buildMenuItems(windowCoreActions.filter((a) => a.id === id), target));
  const group = win.linkGroup ?? null;
  const drawsPage = win.kind === "plot" || win.kind === "snapshot";

  const items: ContextMenuItem[] = joinGroups(
    [
      ...core("window.saveFigure", "window.saveFigureAs", "window.duplicate"),
      ...(canRebind
        ? submenuItem("Change data", datasets.map((d) => ({ label: d.name, radio: true, checked: d.id === win.datasetId, run: () => { if (d.id !== win.datasetId) rebindWindow(win.id, d.id); } })))
        : []),
    ],
    [
      // This menu opens on a floating window, so "Float" is where it is.
      ...(windowsMode
        ? submenuItem("Dock", [
            ...DOCKS.map(([slot, label]): ContextMenuItem => ({ label, radio: true, checked: false, run: () => void runLazy("Docking the window…", () => import("../../store/windowLayoutActions")).then((m) => m.dockRef(`plot:${win.id}`, slot), onLoadFailure) })),
            { label: "Float", radio: true, checked: true, run: () => {} },
          ])
        : []),
      { label: win.winState === "maximized" ? "Restore window" : "Maximize window", run: () => toggleMaximize(win.id) },
    ],
    [
      ...core("window.pin"),
      ...(win.kind === "plot"
        ? submenuItem("Link group", LINK_GROUPS.map((g) => ({ label: g === null ? "Off" : `Group ${g}`, radio: true, checked: g === group, run: () => { if (g !== group) void runLazy("Linking windows…", () => import("../../lib/windowLinkGroup")).then((m) => m.setLinkGroup(win.id, g), onLoadFailure); } })))
        : []),
      ...(drawsPage
        ? submenuItem("Background", BACKGROUNDS.map(([bg, label]) => ({ label, radio: true, checked: win.bg === bg, run: () => { if (win.bg !== bg) setBg(win.id, bg); } })))
        : []),
    ],
    buildMenuItems([windowCloseAction], target),
  );
  return <ContextMenu x={x} y={y} items={items} help={{ label: "plot windows", query: "plot window" }} onClose={onClose} />;
}
