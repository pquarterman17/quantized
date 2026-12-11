// The Q-Q plot's opt-in colours and dashes (`QQOpts`, saved in the view's `dist2Extra.qq`): the scatter, the reference line and
// the confidence band each take a `#rrggbb`, the line and the band a dash kind. Absent = the plot as it always was (the theme's
// first series colour for the points, the muted ink for line and band, a solid line and a dotted band); a value equal to the
// default is dropped, so the saved object stays sparse. The export carries the same values (`qqLookFields` -> `QQOptions`).

import { DASH_KINDS, type DashKind } from "./dashListUi";

export type QQDash = Exclude<DashKind, "custom">;
export interface QQLooks {
  pointColor?: string;
  lineColor?: string;
  bandColor?: string;
  lineDash?: QQDash;
  bandDash?: QQDash;
}

export const QQ_DASHES = DASH_KINDS.filter((k): k is QQDash => k !== "custom");
/** What the line and the band draw when no dash is saved. */
export const QQ_DEFAULT_DASH = { lineDash: "solid", bandDash: "dotted" } as const satisfies Record<"lineDash" | "bandDash", QQDash>;
const HEX = /^#[0-9a-fA-F]{6}$/;

/** The look fields of a saved `qq` object, each kept only when well formed and not the default. */
export function cleanQQLooks(o: Record<string, unknown>): QQLooks {
  const out: QQLooks = {};
  for (const k of ["pointColor", "lineColor", "bandColor"] as const) if (typeof o[k] === "string" && HEX.test(o[k])) out[k] = o[k].toLowerCase();
  for (const k of ["lineDash", "bandDash"] as const) {
    const v = o[k];
    if (QQ_DASHES.includes(v as QQDash) && v !== QQ_DEFAULT_DASH[k]) out[k] = v as QQDash;
  }
  return out;
}

/** The draw's `qqLooks` field: the look fields of the saved options, or nothing when none is set. */
export function qqLooksDraw(o: QQLooks | undefined): { qqLooks?: QQLooks } {
  const looks = o ? cleanQQLooks({ ...o }) : {};
  return Object.keys(looks).length ? { qqLooks: looks } : {};
}

/** The export request's `dist3` look fields (`point_color`, `line_color`, `band_color`, `line_dash`, `band_dash`). */
export const qqLookFields = (o: QQLooks | undefined) => ({
  ...(o?.pointColor ? { point_color: o.pointColor } : {}), ...(o?.lineColor ? { line_color: o.lineColor } : {}),
  ...(o?.bandColor ? { band_color: o.bandColor } : {}),
  ...(o?.lineDash ? { line_dash: o.lineDash } : {}), ...(o?.bandDash ? { band_dash: o.bandDash } : {}),
});
