// A legend box for tests: jsdom lays nothing out, so its size follows what the settle SAYS on the element that holds it.
import { vi } from "vitest";

export const rect = (left: number, top: number, width: number, height: number): DOMRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

/** What is said on `holder`: columns (or `stated`), text share and shift. */
export const said = (holder: HTMLElement, stated = 1) => {
  const v = (name: string) => parseFloat(holder.style.getPropertyValue(name));
  return { columns: v("--qz-lg-n") || stated, scale: v("--qz-lg-fit") || 1, dx: v("--qz-lg-dx") || 0, dy: v("--qz-lg-dy") || 0 };
};

/** Stand `box` in `holder` with its natural top left at `place(w, h)`, every column `col` px wide and every row `row` px high. */
export function standIn(box: HTMLElement, holder: HTMLElement, rows: number, stated: number, col: number, row: number, place: (w: number, h: number) => [number, number]): void {
  const size = () => { const s = said(holder, stated); return [s.columns * col * s.scale, Math.ceil(rows / s.columns) * row * s.scale, s.dx, s.dy] as const; };
  vi.spyOn(box, "getBoundingClientRect").mockImplementation(() => { const [w, h, dx, dy] = size(), [x, y] = place(w, h); return rect(x + dx, y + dy, w, h); });
  vi.spyOn(box, "offsetWidth", "get").mockImplementation(() => size()[0]);
  vi.spyOn(box, "offsetHeight", "get").mockImplementation(() => size()[1]);
}

/** A legend element of `rows` rows, `stated` columns by row. */
export function legendEl(rows: number, stated: number, style: string, cls = "qzk-legend"): HTMLElement {
  const el = document.createElement("div");
  el.className = cls;
  el.setAttribute("style", style);
  el.innerHTML = `<div class="qzk-legend-grid" style="--lg-n: ${stated}">${Array.from({ length: rows }, (_, i) => `<div class="it" data-display="${i}" style="font-size: 15px">name ${i}</div>`).join("")}</div>`;
  return el;
}
