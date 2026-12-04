// The write side of the curve popup opened ON ONE CURVE OF ONE PANEL of an imported page (docs/panels_own_contract.md, sections 3 and 4):
// the curve's look is `PanelView.seriesStyles[channel]`, its legend text `seriesLabels[channel]`, both over the import's. Like the axis
// commit it writes ONLY the keys the user changed, and a key put back to the import's value leaves the override. Lazy (the popup chunk).

import { setPanelViews } from "../store/panelViewSet";
import { useApp } from "../store/useApp";
import { PANEL_STYLE_KEYS, type PanelStyle, type PanelView } from "./panelViews";
import { panelContext } from "./panelScope";
import type { SeriesStyle } from "./seriesStyleTypes";

const round12 = (_k: string, v: unknown): unknown => (typeof v === "number" && Number.isFinite(v) ? Number(v.toPrecision(12)) : v);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a, round12) === JSON.stringify(b, round12);

/** The curve's override after the draft `style` and `name` are applied over the panel as drawn. `style` is the whole draft of the curve. */
export function curveOverride(own: PanelView, channel: number, imp: SeriesStyle | undefined, shown: SeriesStyle | undefined, style: SeriesStyle, name: string, shownName: string, impName: string): PanelView {
  const out: PanelView = { ...own };
  const mine: PanelStyle = { ...(own.seriesStyles?.[channel] ?? {}) };
  const rec = mine as Record<string, unknown>;
  for (const k of PANEL_STYLE_KEYS) {
    const now = (style as Record<string, unknown>)[k];
    if (same(now, (shown as Record<string, unknown> | undefined)?.[k])) continue;
    const was = (imp as Record<string, unknown> | undefined)?.[k];
    if (now === undefined) {
      if (was === undefined) delete rec[k];
      else rec[k] = null;
    } else if (same(now, was)) delete rec[k];
    else rec[k] = now;
  }
  const styles = { ...out.seriesStyles };
  if (Object.keys(mine).length) styles[channel] = mine;
  else delete styles[channel];
  if (Object.keys(styles).length) out.seriesStyles = styles;
  else delete out.seriesStyles;
  if (name !== shownName) {
    const labels = { ...out.seriesLabels };
    if (name === impName) delete labels[channel];
    else labels[channel] = name;
    if (Object.keys(labels).length) out.seriesLabels = labels;
    else delete out.seriesLabels;
  }
  return out;
}

/** Commit the draft of curve `channel` of panel `key` as ONE write, refused with the reason when the panel is gone. Nothing changed: nothing written. */
export function commitPanelCurve(key: string, channel: number, style: SeriesStyle, name: string): { ok: true } | { ok: false; reason: string } {
  const ctx = panelContext(useApp.getState(), key);
  if (!ctx) return { ok: false, reason: "this panel is no longer on the page" };
  const imp = ctx.base.seriesStyles?.[channel];
  const shown = ctx.shown.seriesStyles?.[channel];
  const next = curveOverride(ctx.own ?? {}, channel, imp, shown, style, name, ctx.shown.seriesLabels?.[channel] ?? "", ctx.base.seriesLabels?.[channel] ?? "");
  if (same(next, ctx.own ?? {})) return { ok: true };
  return setPanelViews({ [key]: next }, "edit panel curve");
}

/** Commit the legend popup of panel `key`: whether it shows, its title and each row's text (a channel's own name over the import's). */
export function commitPanelLegend(key: string, show: boolean, title: string, names: Record<number, string>): { ok: true } | { ok: false; reason: string } {
  const ctx = panelContext(useApp.getState(), key);
  if (!ctx) return { ok: false, reason: "this panel is no longer on the page" };
  const next: PanelView = { ...(ctx.own ?? {}) };
  if (!show) next.showLegend = false;
  else delete next.showLegend;
  if (title !== (ctx.shown.legendTitle ?? "")) {
    if (title === (ctx.base.legendTitle ?? "")) delete next.legendTitle;
    else next.legendTitle = title;
  }
  const labels = { ...next.seriesLabels };
  for (const [k, text] of Object.entries(names)) {
    const ch = Number(k);
    if (text === (ctx.shown.seriesLabels?.[ch] ?? "")) continue;
    if (text === (ctx.base.seriesLabels?.[ch] ?? "")) delete labels[ch];
    else labels[ch] = text;
  }
  if (Object.keys(labels).length) next.seriesLabels = labels;
  else delete next.seriesLabels;
  if (same(next, ctx.own ?? {})) return { ok: true };
  return setPanelViews({ [key]: next }, "edit panel legend");
}
