// The right-click menu of one curve: only what acts on that curve (the graph's
// own commands are on the empty area, the axes' on the axes).

import type { ContextMenuItem, Swatch } from "../../overlays/ContextMenu";
import { choice, joinGroups, submenuItem } from "../../Library/rowMenuGroups";
import { curveActions, orderActions } from "../../../lib/curveContextActions";
import { buildMenuItems } from "../../../lib/contextActions";
import { MARKER_SHAPES } from "../../../lib/markerShapes";
import { markerDecision, seriesTrace } from "../../../lib/markers";
import { PALETTE, type MenuSeries, type PlotMenuContext } from "../../../lib/plotMenu";
import { hasPickedPoints, peakRangeRow, pointRows } from "./pointsMenu";
import type { LineStyle } from "../../../lib/types";

const LINE_OPTS: readonly { value: LineStyle; label: string }[] = [
  { value: "solid", label: "Solid ──" },
  { value: "dashed", label: "Dashed ╌╌" },
  { value: "dotted", label: "Dotted ···" },
];

function swatches(s: MenuSeries, ctx: PlotMenuContext): Swatch[] {
  return PALETTE.map((c) => ({
    key: c.key,
    title: c.title,
    css: c.value.startsWith("--") ? `var(${c.value})` : c.value,
    active: s.style.color === c.value,
    run: () => ctx.setColor(s.channel, c.value),
  }));
}

/** Line / Scatter / Line + symbol, the three dash kinds and the symbol list. Checks what the canvas DRAWS: an
 *  unstyled series' dash or glyph may come from the auto cycle and is then marked "(auto)". */
function styleRows(s: MenuSeries, ctx: PlotMenuContext, overridden: boolean): ContextMenuItem[] {
  const drawn = s.drawn?.style ?? s.style;
  const auto = (label: string, isAuto: boolean | undefined) => (isAuto ? `${label} (auto)` : label);
  const symbols = markerDecision(s.style, ctx.defaultTrace).show;
  const width = s.style.width ?? (seriesTrace(s.style, ctx.defaultTrace) === "Scatter" ? 0 : undefined);
  const lines = width !== 0;
  const mode = !symbols ? "line" : lines ? "both" : "scatter";
  const set = (marker: boolean, line: boolean) => () =>
    // `explicit` so the Preferences default trace cannot add back what was just turned off.
    ctx.setStyle(s.channel, { marker, explicit: true, width: line ? (s.style.width === 0 ? undefined : s.style.width) : 0 });
  const line = drawn.line ?? "solid";
  return joinGroups(
    [
      { header: "Draw as" },
      choice("Line", mode === "line", set(false, true)),
      choice("Scatter", mode === "scatter", set(true, false)),
      choice("Line + symbol", mode === "both", set(true, true)),
    ],
    [
      { header: "Line style" },
      // An "(auto)" dash is checked but not chosen yet: picking it keeps it, whatever the cycle does later.
      ...LINE_OPTS.map((o): ContextMenuItem => {
        const pin = () => ctx.setLine(s.channel, o.value);
        const isAuto = o.value === line && !!s.drawn?.autoLine;
        return isAuto ? { ...choice(auto(o.label, true), true, pin), run: pin } : choice(o.label, line === o.value, pin);
      }),
      {
        label: "Marker",
        submenu: [
          { label: "None", run: set(false, true), checked: !symbols },
          ...MARKER_SHAPES.map((m) => {
            const on = symbols && (drawn.markerShape ?? "circle") === m.value;
            return { label: auto(m.label, on && s.drawn?.autoMarkerShape), run: () => ctx.setMarker(s.channel, true, m.value), checked: on };
          }),
        ],
      },
    ],
    buildMenuItems(curveActions.filter((a) => a.id === "curve.resetStyle"), { series: s, ctx, overridden }),
  );
}

export function curveMenu(ctx: PlotMenuContext, s: MenuSeries): ContextMenuItem[] {
  const overridden = Object.values(s.style).some((v) => v !== undefined);
  const target = { series: s, ctx, overridden };
  const action = (id: string) => buildMenuItems(curveActions.filter((a) => a.id === id), target);
  const extras = ctx.curveExtras ?? [];
  const change = extras.flatMap((i) => ("submenu" in i && i.label.startsWith("Change ") ? [{ ...i, label: i.label.slice("Change ".length).replace(/^w/, "W") }] : []));
  const visibility = extras.filter((i) => "run" in i);
  const p = ctx.pointUnder;
  const point: ContextMenuItem[] = [];
  if (p?.refused) point.push({ label: "Mask this point", run: () => undefined, disabled: true, title: p.refused });
  else if (p) {
    point.push({ label: p.excluded ? `Unmask this point (row ${p.row + 1})` : `Mask this point (row ${p.row + 1})`, run: p.toggle });
    if (p.format) point.push({ label: "Format this point…", run: p.format });
  }
  // With picked points the point rows and theirs share one submenu, so the menu stays within its cap.
  const picked = hasPickedPoints(ctx) || ctx.peakRange !== null;
  return joinGroups(
    [
      { header: s.label },
      { swatches: swatches(s, ctx) },
      ...submenuItem("Style", styleRows(s, ctx, overridden)),
      ...action("curve.rename"),
      ...action("curve.toggleHidden"),
      ...visibility,
      ...action("curve.toggleY2"),
      ...submenuItem("Order", buildMenuItems(orderActions, target)),
      ...submenuItem("Change data", change),
    ],
    // No "F" beside it: that key opens the fit on the first curve, not on this one.
    [{ label: "Fit this curve…", run: () => ctx.fitCurve(s.channel) }],
    picked ? submenuItem("Points", joinGroups(point, pointRows(ctx), ctx.peakRange ? [peakRangeRow(ctx)] : [])) : point,
    [
      ...(ctx.openDetails ? [{ label: "Format curve…", run: () => ctx.openDetails!(s.channel) }] : []),
      {
        label: "Remove from graph",
        run: () => ctx.removeCurve?.(s.channel),
        disabled: !ctx.removeCurve,
        title: ctx.removeCurve ? undefined : "No other curve would be left visible.",
      },
    ],
  );
}
