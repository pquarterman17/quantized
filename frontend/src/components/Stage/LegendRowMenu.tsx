// The right-click menu of one legend row (rename, show / hide the curve, move to the other Y axis, move earlier / later, the Legend
// popup). Lazy: `PlotLegend` loads it on the first right-click, so the legend itself pays for none of these items at first paint.
import ContextMenu, { type ContextMenuItem } from "../overlays/ContextMenuLazy";
import { openFigureDialog } from "../../store/figureDialogs";
import { addMoreLegend, newLegendRefusal } from "../../store/moreLegends";
import { displayedWindowTitle } from "../../lib/plotWindows";
import { useApp } from "../../store/useApp";
import { onLoadFailure, runLazy } from "../../lib/runLazy";


const ONLY_CURVE_MOVE = "This is the graph's only curve: copy it instead, or add another curve first";

export interface LegendRowMenuTarget { x: number; y: number; channel: number; i: number }

export default function LegendRowMenu({ menu, plotted, onClose, onRename, move }: {
  menu: LegendRowMenuTarget;
  plotted: number[];
  onClose: () => void;
  onRename: (channel: number) => void;
  move: (i: number, dir: -1 | 1) => void;
}) {
  const hiddenChannels = useApp((s) => s.hiddenChannels);
  const toggleHidden = useApp((s) => s.toggleHidden);
  const y2Keys = useApp((s) => s.y2Keys);
  const setY2Keys = useApp((s) => s.setY2Keys);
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
  const items: ContextMenuItem[] = [
    { label: "Format legend…", run: () => openFigureDialog({ kind: "legend" }) },
    { label: "Move to a new legend", run: () => { const id = addMoreLegend([menu.channel]); if (id) openFigureDialog({ kind: "legend", id }); }, disabled: !!newLegendRefusal(), title: newLegendRefusal() ?? "Takes this curve out of the first legend into a legend of its own" },
    { separator: true },
    { label: "Rename…", run: () => onRename(menu.channel) },
    { label: isHidden ? "Show" : "Hide", run: () => toggleHidden(menu.channel), disabled: !isHidden && visibleCount <= 1, title: !isHidden && visibleCount <= 1 ? "It is the only visible curve." : undefined },
    { separator: true },
    { label: "Move to window", submenu: toWindow(false), disabled: others.length === 0 || onlyCurve, title: others.length === 0 ? "There is no other graph window." : onlyCurve ? ONLY_CURVE_MOVE : undefined },
    { label: "Copy to window", submenu: toWindow(true), disabled: others.length === 0, title: others.length === 0 ? "There is no other graph window." : undefined },
    { separator: true },
    { label: onY2 ? "Move to left Y axis" : "Move to right Y axis", run: () => toggleY2(menu.channel) },
    { separator: true },
    { label: "Move earlier (draw under)", run: () => move(menu.i, -1), disabled: menu.i === 0, title: menu.i === 0 ? "Already drawn first (lowest)." : undefined },
    { label: "Move later (draw over)", run: () => move(menu.i, 1), disabled: menu.i === plotted.length - 1, title: menu.i === plotted.length - 1 ? "Already drawn last (on top)." : undefined },
  ];
  return <ContextMenu x={menu.x} y={menu.y} help={{ label: "plot series", query: "plot" }} onClose={onClose} items={items} />;
}
