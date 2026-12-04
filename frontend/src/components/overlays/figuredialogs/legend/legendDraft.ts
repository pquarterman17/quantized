// The Legend popup's draft: what the popup holds until Apply, and how it turns back into the view's fields. The look is held as strings
// (what the user typed) and read through `readLegendLook` on the way out, so a blank or damaged entry is as if it was never set; two
// drafts are compared BY VALUE (`sameDraft`), never by identity. Rows are held by the curve's own key (its channel).
import { legendRowOrder, readLegendLook, type LegendLook } from "../../../../lib/legendLookRead";
import type { AxisLabelStyle } from "../../../../lib/types";
import type { LegendPos } from "../../../../store/useApp";

export interface DraftRow { channel: number; text: string; listed: boolean }

export interface LegendDraft {
  show: boolean;
  pos: LegendPos;
  title: string;
  font: AxisLabelStyle | undefined;
  family: string;
  color: string | undefined;
  frameColor: string | undefined;
  frameWidth: string;
  bg: string | undefined;
  bgOpacity: string; // percent
  columns: string; // "" (one column), "1" to "6", or "row"
  swatch: string;
  gap: string;
  rows: DraftRow[];
}

const str = (n: number | undefined, scale = 1): string => (n === undefined ? "" : String(Math.round(n * scale * 1000) / 1000));
const num = (s: string, scale = 1): number | undefined => (s.trim() !== "" && Number.isFinite(Number(s)) ? Number(s) / scale : undefined);

interface View {
  showLegend: boolean; legendPos: LegendPos; legendTitle: string | null; legendFont: AxisLabelStyle | undefined; legendLook: unknown;
  seriesLabels: Record<number, string>;
}

export function draftFromView(v: View, channels: readonly number[]): LegendDraft {
  const l = readLegendLook(v.legendLook);
  const order = legendRowOrder(l, channels, channels.map((_, i) => i)).map((i) => channels[i]!);
  return {
    show: v.showLegend, pos: v.legendPos, title: v.legendTitle ?? "", font: v.legendFont,
    family: l?.family ?? "", color: l?.color, frameColor: l?.frameColor, frameWidth: str(l?.frameWidth),
    bg: l?.bg, bgOpacity: str(l?.bgOpacity, 100), columns: l?.oneRow ? "row" : str(l?.columns), swatch: str(l?.swatch), gap: str(l?.gap),
    rows: order.map((channel) => ({ channel, text: v.seriesLabels[channel] ?? "", listed: !l?.hide?.includes(channel) })),
  };
}

/** The look the draft stands for (undefined when it sets nothing). The row lists keep their own: the natural order and every row
 *  listed are no lists at all, so a legend nobody arranged saves nothing. */
export function lookFromDraft(d: LegendDraft, channels: readonly number[]): LegendLook | undefined {
  const natural = d.rows.every((r, i) => r.channel === channels[i]);
  const hide = d.rows.filter((r) => !r.listed).map((r) => r.channel);
  return readLegendLook({
    family: d.family || undefined, color: d.color, frameColor: d.frameColor, frameWidth: num(d.frameWidth),
    bg: d.bg, bgOpacity: num(d.bgOpacity, 100), columns: d.columns === "row" ? undefined : num(d.columns), oneRow: d.columns === "row" || undefined,
    swatch: num(d.swatch), gap: num(d.gap), hide, order: natural ? undefined : d.rows.map((r) => r.channel),
  });
}

export const sameDraft = (a: LegendDraft, b: LegendDraft): boolean => JSON.stringify(a) === JSON.stringify(b);
