import { describe, expect, it } from "vitest";

import { guardLogX, xAllPositive } from "./logXGuard";
import type { Dataset } from "./types";

const ds = (time: number[], values: number[][] = time.map((t) => [t])) =>
  ({ data: { time, values, labels: ["I"], units: [""], metadata: {} } }) as unknown as Dataset;

describe("guardLogX", () => {
  it("keeps log X for positive X", () => {
    const view = { xScale: "log" as const, yScale: "log" as const, xKey: null };
    expect(guardLogX(view, ds([0.01, 0.1, 1]))).toBe(view);
  });

  it("returns a linear X (and leaves Y alone) when X has a zero or negative value", () => {
    const out = guardLogX({ xScale: "log", yScale: "log", xKey: null }, ds([-5e-5, 0.001, 0.01]));
    expect(out).toEqual({ xScale: "linear", yScale: "log", xKey: null });
  });

  it("reads the chosen X channel, not time", () => {
    expect(xAllPositive(ds([1, 2], [[-1], [2]]), 0)).toBe(false);
    expect(xAllPositive(ds([-1, 2], [[1], [2]]), 0)).toBe(true);
  });

  it("does not touch a view that is not log X, or no dataset", () => {
    const view = { xScale: "linear" as const };
    expect(guardLogX(view, ds([-1]))).toBe(view);
    expect(guardLogX({ xScale: "log" }, undefined)).toEqual({ xScale: "log" });
  });
});
