// The right-click menu of one legend row (GUI_REDESIGN_PLAN section 5): rename, hide, right Y axis, order, move / copy the
// curve, Format curve. The legend's own commands are on the legend box's menu (Stage/plotmenu/legendMenu.ts). Lazy: `PlotLegend` loads it on the first right-click, so the legend itself pays for none of these items at first paint.
import ContextMenu, { type ContextMenuItem } from "../overlays/ContextMenuLazy";
import { openFigureDialog } from "../../store/figureDialogs";
import { addMoreLegend, newLegendRefusal } from "../../store/moreLegends";
import { displayedWindowTitle } from "../../lib/plotWindows";
import { useApp } from "../../store/useApp";
import { onLoadFailure, runLazy } from "../../lib/runLazy";


const ONLY_CURVE_MOVE = "This is the graph's only curve: copy it instead, or add another curve first";

export interface LegendRowMenuTarget { x: number; y: number; channel: number; i: number }

export default function LegendRowMenu({ menu, plotted, onClose, onRename }: {
  menu: LegendRowMenuTarget;
  plotted: number[];
  onClose: () => void;
  onRename: (channel: number) => void;
}) {
  const hiddenChannels = useApp((s) => s.hiddenChannels);
  const toggleHidden = useApp((s) => s.toggleHidden);
  const y2Keys = useApp((s) => s.y2Keys);
  const setY2Keys = useApp((s) => s.setY2Keys);
  const setSeriesOrder = useApp((s) => s.setSeriesOrder);
  // Toggle a plotted channel between the primary (left) and secondary (right) Y axis: the right-click equivalent of the dual-Y picker in the Channels card.
  const toggleY2 = (channel: number) => {
    const set = new Set(y2Keys ?? []);
    if (set.has(channel)) set.delete(channel);
    else set.add(channel);
    setY2Keys(set.size ? [...set] : null);
  };
  const isHidden = hiddenChannels.includes(menu.channel);
  const visibleCount = plotted.filter((c) => !hiddenChannels.includes(c)).length;
  // Move / copy the curve to another plot window (the keyboard + menu path of the drag onto that window).
  const sourceWindow = useApp((s) => s.focusedWindowId);
  const windows = useApp((s) => s.plotWindows);
  const datasets = useApp((s) => s.datasets);
  const others = windows.filter((w) => (w.kind === "panel" || (w.kind === "plot" && !!w.datasetId)) && w.id !== sourceWindow);
  const toWindow = (copy: boolean): ContextMenuItem[] =>
    others.map((w) => ({
      label: displayedWindowTitle(w, datasets),
      run: () => { if (sourceWindow) void runLazy("Loading curve move…", () => import("../../store/legendCurveMove")).then((m) => m.moveOrCopyCurve(sourceWindow, menu.channel, w.id, copy), onLoadFailure); },
    }));
  const onY2 = (y2Keys ?? []).includes(menu.channel);
  const onlyCurve = plotted.length < 2; // moveOrCopyCurve refuses it too; say so before the click
  const onlyVisible = !isHidden && visibleCount <= 1;
  // The canvas curve menu's own wording and order moves (lib/curveContextActions.ts).
  const order = (label: string, to: number): ContextMenuItem => {
    const off = to === menu.i || to < 0 || to >= plotted.length;
    return {
      label,
      run: () => {
        const next = plotted.filter((c) => c !== menu.channel);
        next.splice(to, 0, menu.channel);
        setSeriesOrder(next);
      },
      disabled: off,
      title: off ? (to > menu.i || label === "Bring to front" ? "Already drawn last (on top)." : "Already drawn first (lowest).") : undefined,
    };
  };
  const items: ContextMenuItem[] = [
    { label: "Rename…", run: () => onRename(menu.channel) },
    { label: isHidden ? "Show" : "Hide", run: () => toggleHidden(menu.channel), disabled: onlyVisible, title: onlyVisible ? "It is the only visible curve." : undefined },
    { label: "Right Y axis", checked: onY2, run: () => toggleY2(menu.channel) },
    {
      label: "Order",
      submenu: [order("Bring to front", plotted.length - 1), order("Send to back", 0), order("Forward", menu.i + 1), order("Backward", menu.i - 1)],
    },
    { separator: true },
    { label: "Move to window", submenu: toWindow(false), disabled: others.length === 0 || onlyCurve, title: others.length === 0 ? "There is no other graph window." : onlyCurve ? ONLY_CURVE_MOVE : undefined },
    { label: "Copy to window", submenu: toWindow(true), disabled: others.length === 0, title: others.length === 0 ? "There is no other graph window." : undefined },
    { label: "Move to a new legend", run: () => { const id = addMoreLegend([menu.channel]); if (id) openFigureDialog({ kind: "legend", id }); }, disabled: !!newLegendRefusal(), title: newLegendRefusal() ?? "Takes this curve out of the first legend into a legend of its own" },
    { separator: true },
    { label: "Format curve…", run: () => openFigureDialog({ kind: "plotDetails", channel: menu.channel }) },
  ];
  return <ContextMenu x={menu.x} y={menu.y} help={{ label: "plot series", query: "plot" }} onClose={onClose} items={items} />;
}
