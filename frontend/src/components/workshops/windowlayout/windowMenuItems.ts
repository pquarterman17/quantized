// A layout window's own menu: what its title bar's menu button and its right-click both open. The figure and window
// actions are the classic title menu's registry (windows/windowMenu.ts); the places it can go replace the four dock
// buttons the title bar used to carry.

import { buildMenuItems } from "../../../lib/contextActions";
import type { PlotWindow } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import type { Slot, WindowRef } from "../../../lib/windowLayout/types";
import { dockRef, floatRef } from "../../../store/windowLayoutActions";
import type { ContextMenuItem } from "../../overlays/contextMenuTypes";
import { setWindowBackground, setWindowLink, windowCoreActions } from "../../windows/windowMenu";
import { focusTitleBarSoon } from "./useLayoutKeyboard";

export const PLACES: readonly { slot: Slot | null; label: string }[] = [
  { slot: "centre", label: "Dock center" },
  { slot: "left", label: "Dock left" },
  { slot: "bottom", label: "Dock bottom" },
  { slot: "right", label: "Dock right" },
  { slot: null, label: "Float" },
];

export interface WindowMenuArgs {
  refId: WindowRef;
  slot: Slot | null;
  /** The plot-family window behind the ref; absent for Style, Data, Analysis and tools. */
  win?: PlotWindow;
  datasets: readonly Dataset[];
  rebind: (datasetId: string) => void;
  rename: () => void;
  /** Move out to a desktop window, or back; absent where that is not possible. */
  popOut?: { label: string; run: () => void };
  /** Absent where the window cannot be maximized. */
  maximize?: { on: boolean; run: () => void };
  /** Shown beside the edge's tabs instead of as one; offered on an edge that has tabs to leave, and to a window that left them. */
  outsideTabs?: { on: boolean; run: () => void };
  /** Why Close is refused, if it is. */
  closeOff?: string;
  close: () => void;
}

const part = (ids: readonly string[], win: PlotWindow): ContextMenuItem[] =>
  buildMenuItems(windowCoreActions.filter((a) => ids.includes(a.id)), { win });

const GROUPS = [null, 1, 2, 3] as const;
const BACKGROUNDS = [["theme", "Theme"], ["light", "Light"], ["dark", "Dark"]] as const;

/** The link group and background as choices that show the current one: the title bar has no button that cycles them. */
function looks(win: PlotWindow): ContextMenuItem[] {
  const group = win.linkGroup ?? null;
  const link: ContextMenuItem = {
    label: `Link window group: ${group ?? "off"}`,
    submenu: GROUPS.map((g) => ({
      label: g === null ? "Off" : `Group ${g}`,
      checked: g === group,
      run: () => { if (g !== group) setWindowLink(win.id, g); },
    })),
  };
  const bg: ContextMenuItem = {
    label: `Window background: ${BACKGROUNDS.find(([v]) => v === win.bg)?.[1] ?? "Theme"}`,
    submenu: BACKGROUNDS.map(([v, label]) => ({ label, checked: v === win.bg, run: () => { if (v !== win.bg) setWindowBackground(win.id, v); } })),
  };
  return win.kind === "plot" ? [link, bg] : [bg];
}

export function windowMenuItems(a: WindowMenuArgs): ContextMenuItem[] {
  const { win, slot, refId } = a;
  const canRebind = win !== undefined && win.kind !== "snapshot" && win.kind !== "panel" && a.datasets.length > 0;
  return [
    ...(win
      ? [
          ...part(["window.saveFigure", "window.saveFigureAs", "window.duplicate"], win),
          { label: "Rename window…", run: a.rename },
          ...(canRebind
            ? [{ label: "Rebind to", submenu: a.datasets.map((d) => ({ label: d.name, run: () => a.rebind(d.id), disabled: d.id === win.datasetId, title: d.id === win.datasetId ? "This window already shows this dataset." : undefined })) }]
            : []),
          { separator: true } as const,
        ]
      : []),
    ...PLACES.map((p): ContextMenuItem => ({
      label: p.label,
      checked: p.slot === slot,
      run: () => {
        if (p.slot === slot) return;
        if (p.slot === null) floatRef(refId);
        else dockRef(refId, p.slot);
        // The frame is rebuilt where it lands: focus its title bar there instead of losing focus to the page.
        focusTitleBarSoon(refId);
      },
    })),
    ...(a.outsideTabs ? [{ label: "Show outside the tabs", checked: a.outsideTabs.on, run: a.outsideTabs.run }] : []),
    ...(a.popOut ? [{ label: a.popOut.label, run: a.popOut.run }] : []),
    ...(a.maximize ? [{ label: a.maximize.on ? "Restore window" : "Maximize window", run: a.maximize.run }] : []),
    ...(win && (win.kind === "plot" || win.kind === "snapshot") ? [{ separator: true } as const, ...part(["window.pin"], win), ...looks(win)] : []),
    { separator: true },
    { label: "Close window", run: a.close, disabled: a.closeOff !== undefined, title: a.closeOff },
  ];
}
