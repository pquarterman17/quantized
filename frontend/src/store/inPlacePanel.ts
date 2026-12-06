// Type-in-place editing on a panel of an imported page (plans/OBJECT_EDITOR_CONTRACT.md, "In-place text"): the panel's X and Y axis
// titles and its legend rows. Each writes the panel's OWN view (`panelViews[key]`: `xAxisLabel`, `yAxisLabel`, `seriesLabels`), the
// fields the panel's Axis and Legend popups write and the page export draws, as one undo step.

import { openFigureDialog } from "./figureDialogs";
import { openInPlaceText, type InPlaceBox } from "./inPlaceText";
import { setPanelView } from "./panelViewSet";
import { useApp } from "./useApp";

const viewOf = (key: string) => useApp.getState().panelViews?.[key] ?? {};

/** The panel title strip: where, in client px, an axis title of a panel whose plot is `root` (uPlot's outer box) and `over` stands;
 *  null when (x, y) is not on it. `size` is the title band's thickness (uPlot's `labelSize`). */
export function panelTitleBox(axis: "x" | "y", root: Pick<DOMRect, "left" | "right" | "top" | "bottom">, over: Pick<DOMRect, "left" | "right" | "top" | "bottom">, x: number, y: number, size: number, text: string): InPlaceBox | null {
  const band = Math.max(18, size);
  const px = 12;
  const len = Math.max(30, text.length * px * 0.6);
  if (axis === "x") {
    if (y < root.bottom - band || y > root.bottom || x < over.left || x > over.right) return null;
    return { left: (over.left + over.right) / 2 - len / 2, top: root.bottom - band / 2 - px / 2 - 2, width: len, height: px + 4 };
  }
  if (x < root.left || x > root.left + band || y < over.top || y > over.bottom) return null;
  return { left: (over.left + over.right) / 2 - len / 2, top: (over.top + over.bottom) / 2 - px / 2 - 2, width: len, height: px + 4 };
}

/** Double-click on a panel's axis title: `text` is the title as drawn; `vertical` titles are typed in a horizontal box about their middle. */
export function editPanelTitle(key: string, axis: "x" | "y", text: string, title: InPlaceBox, vertical: boolean, cover: InPlaceBox): void {
  const field = axis === "x" ? "xAxisLabel" : "yAxisLabel";
  const centre = { x: cover.left + cover.width / 2, y: cover.top + cover.height / 2 };
  const box = vertical ? { left: centre.x - title.width / 2, top: centre.y - title.height / 2, width: title.width, height: title.height } : title;
  openInPlaceText({
    box,
    cover,
    text,
    label: `${axis === "x" ? "X" : "Y"} axis title of this panel`,
    align: "center",
    font: { size: 12 },
    onCommit: (typed) => void setPanelView(key, { ...viewOf(key), [field]: typed }, `edit panel ${axis.toUpperCase()} title`),
    onMore: () => openFigureDialog({ kind: "axis", axis, scope: { panel: key } }),
  });
}

/** Double-click on one row's label of a panel's legend. The curve keeps its data name; the typed text is the panel's override for it. */
export function editPanelLegendRow(key: string, channel: number, text: string, labelEl: Element): void {
  const r = labelEl.getBoundingClientRect();
  const cs = labelEl.ownerDocument.defaultView?.getComputedStyle(labelEl);
  openInPlaceText({
    box: { left: r.left, top: r.top, width: r.width, height: r.height },
    text,
    label: `Legend label of curve ${channel}`,
    font: { family: cs?.fontFamily, size: cs ? parseFloat(cs.fontSize) : undefined, color: cs?.color },
    onCommit: (typed) => {
      const labels = { ...(viewOf(key).seriesLabels ?? {}) };
      if (typed.trim()) labels[channel] = typed.trim();
      else delete labels[channel];
      setPanelView(key, { ...viewOf(key), seriesLabels: Object.keys(labels).length ? labels : undefined }, "rename panel curve");
    },
    onMore: () => openFigureDialog({ kind: "legend", scope: { panel: key } }),
  });
}

/** A panel's stored axis title, for the box when the drawn axis carries none. */
export function panelAxisLabel(key: string, axis: "x" | "y"): string {
  const view = useApp.getState().panelViews?.[key];
  return (axis === "x" ? view?.xAxisLabel : view?.yAxisLabel) ?? "";
}
