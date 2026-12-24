import { describe, expect, it } from "vitest";

import { intoTurn } from "./roiFrame";

describe("intoTurn (mirrors calc/_box_frame.into_turn)", () => {
  const axis = (...v: number[]) => Float64Array.from(v);
  it.each([
    [200, axis(-2, 190, 358), 200],
    [200, axis(-0.001, 190, 210), 200],
    [200, axis(0, 360), 200],
    [180, axis(-180, 175), -180],
    [-1, axis(-2, 358), -1],
    [360, axis(5, 355), 0],
  ])("reports %d on its axis", (value, coords, want) => {
    expect(intoTurn(value, coords)).toBeCloseTo(want, 9);
  });
});
