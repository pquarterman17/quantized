// The classic plot window title bar's right-click menu (GUI_REDESIGN_PLAN
// section 5; the window layout's frames have their own menu, windowlayout/windowMenuItems.ts,
// which adds Dock and shares the rows below),
// moved out of WindowTitleButtons so it (and the `windowMenu` action registry
// behind it) loads on the first right-click instead of with every window frame.
// WindowTitleButtons still owns WHEN it opens. Link group and background are
// choices that show the current value; the title-bar buttons still cycle them.

import { buildMenuItems } from "../../lib/contextActions";
import type { PlotWindow } from "../../lib/plotview";
import { useApp } from "../../store/useApp";
import { useWindowsStore } from "../../store/hooks/useWindowsStore";
import { joinGroups } from "../Library/rowMenuGroups";
import ContextMenu, { type ContextMenuItem } from "../overlays/ContextMenu";
import { windowCloseAction, windowCoreActions, type WindowActionTarget } from "./windowMenu";
import { changeDataRows, windowLookRows } from "./windowMenuRows";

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
  const rebindWindow = useWindowsStore((s) => s.rebindWindow);
  const toggleMaximize = useWindowsStore((s) => s.toggleMaximizeWindow);
  const target: WindowActionTarget = { win };
  const core = (...ids: string[]) => ids.flatMap((id) => buildMenuItems(windowCoreActions.filter((a) => a.id === id), target));

  const items: ContextMenuItem[] = joinGroups(
    [
      ...core("window.saveFigure", "window.saveFigureAs", "window.duplicate"),
      ...(canRebind ? changeDataRows(win, datasets, (id) => rebindWindow(win.id, id)) : []),
    ],
    [{ label: win.winState === "maximized" ? "Restore window" : "Maximize window", run: () => toggleMaximize(win.id) }],
    [
      ...core("window.pin"),
      ...windowLookRows(win),
    ],
    buildMenuItems([windowCloseAction], target),
  );
  return <ContextMenu x={x} y={y} items={items} help={{ label: "graph windows", query: "graph window" }} onClose={onClose} />;
}
