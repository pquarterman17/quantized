// Hover help that costs no React render: uPlot's own cursor hooks, DOM written directly.
//  - Pointer tool: a small tooltip (series, x, y) at the point nearest the mouse, shown only within SNAP_PX of a curve.
//  - Data cursor: BOTH guides snap to that point (the vertical one already followed the nearest x; the horizontal one
//    followed the mouse), so the guides cross on the value the readout chip states.
// Lazy: rides the tool-dock chunk (lib/uplotToolPlugins.ts).

import type uPlot from "uplot";

import { readAff } from "./hostedOwnY";
import type { PlotPayload } from "./plotdata";

const SNAP_PX = 24;

interface Hit {
  s: number;
  x: number;
  y: number;
  px: number;
  py: number;
}

/** The visible series whose point at row `idx` is nearest `top` (CSS px, vertically); null when none has a value there. */
function nearestAt(u: uPlot, idx: number, top: number): Hit | null {
  const x = u.data[0][idx];
  if (x == null || !Number.isFinite(x)) return null;
  let best: Hit | null = null;
  for (let s = 1; s < u.data.length; s++) {
    if (u.series[s]?.show === false) continue;
    const y = u.data[s][idx];
    if (y == null || !Number.isFinite(y)) continue;
    const py = u.valToPos(y, u.series[s].scale ?? "y");
    if (!Number.isFinite(py)) continue;
    if (!best || Math.abs(py - top) < Math.abs(best.py - top)) best = { s, x, y, px: u.valToPos(x, "x"), py };
  }
  return best;
}

const sorted = (u: uPlot): boolean => (u.series[0].sorted as number | undefined) !== 0 && Number.isFinite(u.data[0][0] ?? NaN);
const num = (v: number): string => String(+v.toPrecision(5));

export function hoverPlugin(mode: "pointer" | "cursor", shift?: number[], disp?: Pick<PlotPayload, "series">): uPlot.Plugin {
  let tip: HTMLDivElement | undefined;
  return {
    hooks: {
      init: (u: uPlot) => {
        if (mode === "cursor") {
          const own = u.cursor.move;
          u.cursor.move = (self, left, top) => {
            const [l, t] = own ? own(self, left, top) : [left, top];
            if (l < 0 || !sorted(self)) return [l, t];
            const idx = self.posToIdx(l);
            const hit = idx == null ? null : nearestAt(self, idx, t);
            return hit ? [hit.px, hit.py] : [l, t];
          };
          return;
        }
        tip = document.createElement("div");
        tip.className = "qzk-hover-tip";
        tip.setAttribute("aria-hidden", "true");
        tip.style.cssText =
          "position:absolute;display:none;pointer-events:none;z-index:5;padding:2px 7px;border-radius:4px;white-space:nowrap;font:var(--font-size-sm) var(--font-ui);font-variant-numeric:tabular-nums;color:var(--text);background:var(--surface-2);border:1px solid var(--border)";
        u.over.appendChild(tip);
      },
      setCursor: (u: uPlot) => {
        if (mode !== "pointer" || !tip) return;
        const { left, top, idx } = u.cursor;
        const hit = idx != null && left != null && left >= 0 && top != null && u.select.width <= 0 ? nearestAt(u, idx, top) : null;
        if (!hit || Math.hypot(hit.px - (left ?? 0), hit.py - (top ?? 0)) > SNAP_PX) {
          tip.style.display = "none";
          return;
        }
        const a = readAff(disp?.series[hit.s - 1]);
        const y = a ? (hit.y - a[1]) / a[0] : hit.y - (shift?.[hit.s] ?? 0);
        const label = u.series[hit.s].label;
        tip.textContent = `${typeof label === "string" && label ? `${label}  ` : ""}x ${num(hit.x)}  y ${num(y)}`;
        tip.style.display = "block";
        // Above-right of the point, flipped inside the plot box so it never leaves it.
        const w = tip.offsetWidth;
        tip.style.left = `${Math.max(0, Math.min(hit.px + 10, u.over.clientWidth - w))}px`;
        tip.style.top = `${hit.py < 28 ? hit.py + 10 : hit.py - 26}px`;
      },
      destroy: () => tip?.remove(),
    },
  };
}
