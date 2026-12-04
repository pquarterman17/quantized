// The resolved wire objects of the violin, strip and paired looks (plan item 53, S30-S32, S35-S37): the screen painters and the matplotlib
// export read the SAME object, every colour a hex, every width in points, the violin's width in slot units. Twins: `calc/figure_violin_look.py`
// and `calc/figure_dist3.py`; the shared geometry of the inner marks is pinned by `tests/fixtures/wire/violin_inner.json`.

import { lookOf, markWire, pointsWire, type BoxLook, type BoxLooks, type MarkWire } from "./boxLook";
import type { InnerKind } from "./statModeLook";

/** What a violin is drawn with when the look sets nothing: the screen's long-standing values. */
export const VIOLIN_DEFAULTS = { fillAlpha: 0.32, edgeWidth: 1.25, width: 60 } as const;

export interface ViolinLookWire {
  fill: string;
  fill_alpha: number;
  edge: string;
  edge_width: number;
  /** The violin's full width in slot units. */
  width: number;
  inner: InnerKind;
  /** null = the ink (screen) / black (export). */
  inner_color: string | null;
  /** null = the default of the kind (the plot's rule size). */
  inner_width: number | null;
  mean: MarkWire | null;
}

const VIOLIN_KEYS: readonly (keyof BoxLook)[] = ["fillColor", "fillAlpha", "edgeColor", "edgeWidth", "width", "inner", "innerColor", "innerWidth", "mean"];
const hasViolinLook = (l: BoxLook | undefined): l is BoxLook => !!l && VIOLIN_KEYS.some((k) => l[k] !== undefined);

export function violinLookWire(look: BoxLook, base: string): ViolinLookWire {
  return {
    fill: look.fillColor ?? base,
    fill_alpha: look.fillAlpha ?? VIOLIN_DEFAULTS.fillAlpha,
    edge: look.edgeColor ?? base,
    edge_width: look.edgeWidth ?? VIOLIN_DEFAULTS.edgeWidth,
    width: (look.width ?? VIOLIN_DEFAULTS.width) / 100,
    inner: look.inner ?? "box",
    inner_color: look.innerColor ?? null,
    inner_width: look.innerWidth ?? null,
    mean: markWire(look.mean, { shape: "diamond", size: 7 }, base, false),
  };
}

/** One wire object per plotted violin (null: no look on this group), or `undefined` when no group has one. */
export function violinLooksWire(looks: BoxLooks | undefined, labels: readonly string[], bases: readonly string[]): (ViolinLookWire | null)[] | undefined {
  if (!looks) return undefined;
  const rows = labels.map((label, i) => {
    const l = lookOf(looks, label);
    return hasViolinLook(l) ? violinLookWire(l, bases[i] ?? "#000000") : null;
  });
  return rows.some(Boolean) ? rows : undefined;
}

export type StripLookWire = NonNullable<ReturnType<typeof pointsWire>>;

/** One points wire per plotted strip group (null: the plot's own points), or `undefined` when no group has a points look. */
export function stripLooksWire(looks: BoxLooks | undefined, labels: readonly string[], bases: readonly string[], jitter: number): (StripLookWire | null)[] | undefined {
  if (!looks) return undefined;
  const rows = labels.map((label, i) => {
    const p = lookOf(looks, label)?.points;
    return p ? { ...pointsWire(p, bases[i] ?? "#000000", jitter), where: "over" as const } : null;
  });
  return rows.some(Boolean) ? rows : undefined;
}

export interface PairedLookWire {
  lines: boolean;
  /** Points; null = the plot's own (1.2 by direction, 1 otherwise). */
  width: number | null;
  /** Increase, decrease, no change; null where unset (the theme's own). */
  colors: (string | null)[];
}

/** The paired plot's look (the "all" look), or null when nothing is set. */
export function pairedLookWire(looks: BoxLooks | undefined): PairedLookWire | null {
  const l = looks?.["*"];
  if (!l || (l.lines === undefined && l.lineWidth === undefined && !l.increase && !l.decrease && !l.same)) return null;
  return { lines: l.lines ?? true, width: l.lineWidth ?? null, colors: [l.increase ?? null, l.decrease ?? null, l.same ?? null] };
}
