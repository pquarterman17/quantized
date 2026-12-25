// Region statistics read every row, so on a long record they are computed on release, not on each mouse move.
import type uPlot from "uplot";
import { describe, expect, it } from "vitest";

import type { RegionStats } from "./regionStats";
import { LIVE_STATS_MAX_ROWS, statsPlugin } from "./uplotPointerTools";

function drag(rows: number) {
  const x = Array.from({ length: rows }, (_, i) => i);
  const got: (RegionStats | null)[] = [];
  const over = document.createElement("div");
  const u = { over, data: [x, x], series: [{}, {}], posToVal: (px: number) => px, valToPos: (v: number) => v, redraw: () => {} } as unknown as uPlot;
  (statsPlugin((s) => got.push(s), "#000").hooks.ready as (u: uPlot) => void)(u);
  over.dispatchEvent(new MouseEvent("mousedown", { button: 0, clientX: 0 }));
  document.dispatchEvent(new MouseEvent("mousemove", { clientX: 10 }));
  const during = got.at(-1);
  document.dispatchEvent(new MouseEvent("mouseup", { clientX: 10 }));
  return { during, after: got.at(-1) };
}

describe("region statistics on long records", () => {
  it("follow the drag on a short record", () => {
    expect(drag(100).during?.series[0].mean).toBe(5); // 0..10
  });

  it("wait for the release on a long one", () => {
    const { during, after } = drag(LIVE_STATS_MAX_ROWS + 1);
    expect(during).toBeNull();
    expect(after?.series[0].mean).toBe(5);
  });
});
