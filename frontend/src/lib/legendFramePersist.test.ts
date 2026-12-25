// A legend dragged inside the plot is stored as `legendFrameXY`: plot recipes and Graph Builder specs keep it.

import { describe, expect, it } from "vitest";

import { defaultPlotView } from "./plotview";
import { buildDecorBlock, validateDecorBlock } from "./plotspec2";

const at: [number, number] = [0.4, 0.3];

describe("Graph Builder's legend block", () => {
  it("captures and re-reads the place inside the plot", () => {
    const block = buildDecorBlock([], [], { pos: "ne", xy: null, frameXY: at, title: null });
    expect(block?.legend).toEqual({ pos: "ne", frameXY: at });
    expect(validateDecorBlock(JSON.parse(JSON.stringify(block)))?.legend?.frameXY).toEqual(at);
    expect(defaultPlotView().legendFrameXY).toBeNull();
  });
});
