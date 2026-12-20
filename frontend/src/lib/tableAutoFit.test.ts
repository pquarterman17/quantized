import { describe, expect, it } from "vitest";

import { autoTableAt } from "./tableAutoFit";

const ROWS = [["Parameter", "Value"], ["A", "3.014 ± 0.010"], ["τ", "1.988 ± 0.018"], ["C", "0.201 ± 0.008"], ["R²", "0.99955"]];
const t = Array.from({ length: 41 }, (_, i) => i / 4);
const decay = { x: t, y: t.map((v) => 3 * Math.exp(-v / 2) + 0.2) };
const AT: [number, number, number, number] = [0.7, 0.02, 0.27, 0.27];

describe("autoTableAt", () => {
  it("leaves the box alone while its text fits", () => {
    expect(autoTableAt(AT, ROWS, { width: 800, height: 500 }, decay)).toEqual(AT);
  });
  it("grows the box to its text on a narrow plot, inside the frame", () => {
    const frame = { width: 320, height: 300 };
    const out = autoTableAt(AT, ROWS, frame, null);
    expect(out[2]).toBeGreaterThan(AT[2]);
    expect(out[0] + out[2]).toBeLessThanOrEqual(1 + 1e-9);
    expect(out[1] + out[3]).toBeLessThanOrEqual(1 + 1e-9);
  });
  it("moves the grown box off the data on a narrow plot", () => {
    const frame = { width: 320, height: 300 };
    const out = autoTableAt(AT, ROWS, frame, decay);
    // the decay runs top-left to bottom-right: the emptiest places are the top right and the bottom left/middle
    const [l, tp, w, h] = out;
    const covered = decay.x.filter((xv, i) => {
      const u = 0.05 + 0.9 * (xv - 0) / 10;
      const v = 0.05 + 0.9 * (1 - (decay.y[i]! - Math.min(...decay.y)) / (Math.max(...decay.y) - Math.min(...decay.y)));
      return u >= l && u <= l + w && v >= tp && v <= tp + h;
    }).length;
    expect(covered).toBe(0);
  });

  it("keeps off an inset graph or image that lies on its place (and leaves a clear place alone)", () => {
    const frame = { width: 800, height: 500 };
    const inset: [number, number, number, number] = [0.66, 0.0, 0.3, 0.3]; // on AT
    const out = autoTableAt(AT, ROWS, frame, decay, [inset]);
    const apart = out[0] + out[2] <= inset[0] + 1e-6 || out[0] >= inset[0] + inset[2] - 1e-6 || out[1] + out[3] <= inset[1] + 1e-6 || out[1] >= inset[1] + inset[3] - 1e-6;
    expect(apart).toBe(true);
    const elsewhere: [number, number, number, number] = [0.05, 0.6, 0.2, 0.2];
    expect(autoTableAt(AT, ROWS, frame, decay, [elsewhere])).toEqual(AT);
  });
});
