// Write the legend's and the plot title's font (`PlotView.legendFont` / `titleFont`). Lazy-only: reached from the Legend
// popup and the Titles card, so the writer stays off the entry bundle (the field itself rides the view like `legendSize`).
// One call is ONE undo step; a patch that empties the font puts the field away again (absent = the template's font, and
// absent from the saved file).

import { fontStyleOrNull } from "../lib/plotviewDecor";
import type { AxisLabelStyle } from "../lib/types";
import { useApp } from "./useApp";

export type TextFontPart = "legend" | "title";

/** Merge `patch` onto the part's font. `size` in CSS px (6..96 after the sanitizer's clamp); false / undefined keys drop. */
export function setTextFont(part: TextFontPart, patch: Partial<AxisLabelStyle>): void {
  const key = part === "legend" ? "legendFont" : "titleFont";
  const s = useApp.getState();
  const next = fontStyleOrNull({ ...s[key], ...patch });
  s.recordHistory(`format ${part} font`);
  useApp.setState({ [key]: next });
}
