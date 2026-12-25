// Reads an exported matplotlib SVG back in the browser: each axis' data range (fitted from its tick labels' positions
// against the frame), and the legend's place in the frame and row order. Text is SVG <text> in our exports.

import type { Page } from "@playwright/test";

export interface SvgFigure {
  x: [number, number];
  y: [number, number];
  /** The second (right) Y axis, when drawn. */
  y2: [number, number] | null;
  /** Legend box in frame fractions from the top left, and its rows top to bottom. */
  legend: { left: number; top: number; right: number; bottom: number; labels: string[] } | null;
}

export async function readSvgFigure(page: Page, svg: string, log: { x?: boolean; y?: boolean } = {}): Promise<SvgFigure> {
  return page.evaluate(
    ({ svg, log }) => {
      const host = document.createElement("div");
      host.style.cssText = "position:fixed;left:0;top:0;z-index:99999;background:white";
      host.innerHTML = svg.slice(svg.indexOf("<svg"));
      document.body.appendChild(host);
      try {
        const frame = host.querySelector("#axes_1 > g[id^=patch_] path")!.getBoundingClientRect();
        const range = (axes: string, name: "x" | "y", isLog: boolean): [number, number] | null => {
          const points: [number, number][] = [];
          for (const tick of host.querySelectorAll(`#${axes} g[id^=${name}tick_]`)) {
            const text = tick.querySelector("g[id^=text_]");
            if (!text) continue;
            // A log tick is mathtext "10" with a raised exponent: its glyphs read as "102".
            const raw = (text.textContent ?? "").replace(/−/g, "-").replace(/\s+/g, "");
            const v = isLog && /^10-?\d+$/.test(raw) ? 10 ** Number(raw.slice(2)) : Number(raw);
            const mark = tick.querySelector("g[id^=line2d_]")!.getBoundingClientRect();
            if (raw && Number.isFinite(v)) points.push([name === "x" ? mark.x + mark.width / 2 : mark.y + mark.height / 2, isLog ? Math.log10(v) : v]);
          }
          if (points.length < 2) return null;
          const [p, q] = [points[0], points[points.length - 1]];
          const at = (px: number) => p[1] + ((px - p[0]) / (q[0] - p[0])) * (q[1] - p[1]);
          const ends = name === "x" ? [at(frame.left), at(frame.right)] : [at(frame.bottom), at(frame.top)];
          return (isLog ? ends.map((e) => 10 ** e) : ends) as [number, number];
        };
        const box = host.querySelector("g[id^=legend_]");
        const legend = box && (() => {
          const r = box.getBoundingClientRect(); // the whole group: a frameless legend draws no box of its own
          return {
            left: (r.left - frame.left) / frame.width,
            top: (r.top - frame.top) / frame.height,
            right: (r.right - frame.left) / frame.width,
            bottom: (r.bottom - frame.top) / frame.height,
            labels: [...box.querySelectorAll("g[id^=text_]")]
              .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
              .map((t) => (t.textContent ?? "").trim()),
          };
        })();
        return { x: range("axes_1", "x", !!log.x)!, y: range("axes_1", "y", !!log.y)!, y2: range("axes_2", "y", false), legend };
      } finally {
        host.remove();
      }
    },
    { svg, log },
  );
}
