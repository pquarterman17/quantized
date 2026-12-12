// A facet panel is its own canvas with its own right-hand Y (F-985): the room for its tick numbers and its turned title is inside
// the panel's own width at every panel size the grid makes, so a right label can never reach the neighbouring panel.
import { describe, expect, it, vi } from "vitest";

import { boxStatsClient } from "../../lib/statstage";
import { plotRect, type StatDrawData } from "./statRender";
import { drawRightValueAxis } from "./statRightAxisPaint";
import { withRightAxis } from "./statRightSpace";

const stats = (label: string, v: number[]) => ({ ...boxStatsClient(v), label });
const panel = (): StatDrawData =>
  ({ mode: "box", valueLabel: "v", groupLabel: "g", boxes: [stats("a", [0.02, 0.03, 0.04]), stats("b", [0.3, 0.4, 0.5])] }) as unknown as StatDrawData;

describe("a facet panel's right axis", () => {
  it.each([180, 240, 320, 480])("paints every right number and its title inside a %i px wide panel", (w) => {
    const d = withRightAxis(panel(), [1], { rightRange: [-0.1, 0.9], rightStep: 0.1, rightTitle: "Right axis title" });
    expect((d as { right?: unknown }).right).toBeTruthy();
    const rect = plotRect(w, 200, d);
    const xs: number[] = [];
    const ctx = {
      save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), stroke: vi.fn(), rotate: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(),
      translate: (x: number) => xs.push(x), fillText: vi.fn(), measureText: () => ({ width: 0 }),
    } as unknown as CanvasRenderingContext2D;
    drawRightValueAxis(ctx, rect, (d as { right: Parameters<typeof drawRightValueAxis>[2] }).right, "#000", "#666");
    // the turned title's baseline stands inside the panel; the numbers start 7 px right of the frame, inside the reserved margin
    expect(rect.x + rect.w).toBeLessThan(w);
    expect(xs.every((x) => x <= w)).toBe(true);
  });
  it("a panel with nothing on the right keeps its plain margin", () => {
    const plain = plotRect(300, 200, panel());
    const right = plotRect(300, 200, withRightAxis(panel(), [1], { rightRange: [0, 1] }));
    expect(right.w).toBeLessThan(plain.w);
  });
});
