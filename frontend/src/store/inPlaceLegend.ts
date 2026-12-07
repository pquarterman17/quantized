// Type-in-place editing of ONE legend row's label (plans/OBJECT_EDITOR_CONTRACT.md, "In-place text"). The box stands over the
// row's text and shows just the label as drawn (no Origin codes); its swatch stays, and the curve keeps its data name: the typed
// text is the row's override (`PlotView.seriesLabels`), as the old inline rename was. A label with colour or size runs
// (`LegendLook.rich`) is not edited as plain text: the Legend popup holds those, and a double-click opens it.

import { openFigureDialog } from "./figureDialogs";
import { openInPlaceText } from "./inPlaceText";
import { useApp } from "./useApp";

export const RICH_ROW_TITLE = "This label has colour or size runs: double-click opens the Legend popup, where they are edited.";

/** Open the box over `labelEl` (the row's `.qzk-legend-label`). `text` is the row as drawn, `fallback` its name without a rename. */
export function editLegendRow(labelEl: Element, channel: number, text: string, fallback: string, rich: boolean, legendId?: string): void {
  const popup = () => openFigureDialog(legendId ? { kind: "legend", id: legendId } : { kind: "legend" });
  if (rich) return popup();
  const r = labelEl.getBoundingClientRect();
  const cs = labelEl.ownerDocument.defaultView?.getComputedStyle(labelEl);
  openInPlaceText({
    box: { left: r.left, top: r.top, width: r.width, height: r.height },
    text,
    label: `Legend label for ${fallback}`,
    font: { family: cs?.fontFamily, size: cs ? parseFloat(cs.fontSize) : undefined, weight: cs?.fontWeight, italic: cs?.fontStyle === "italic", color: cs?.color },
    // The typed name equal to the curve's own is no rename: the override is cleared, so the row follows its data again.
    onCommit: (typed) => useApp.getState().setSeriesLabel(channel, typed.trim() === fallback ? "" : typed),
    onMore: popup,
  });
}
