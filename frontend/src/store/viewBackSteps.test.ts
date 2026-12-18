import { beforeEach, describe, expect, it } from "vitest";

import { useApp } from "./useApp";

describe("Back after a zoom keeps the page's typed tick steps (usability pass 41)", () => {
  beforeEach(() => {
    useApp.setState({ xLim: null, yLim: null, xStep: 0.5, yStep: 2, viewHistory: [], viewFuture: [] });
  });

  it("a zoom clears the steps and Back restores them; Forward clears them again", () => {
    const s = () => useApp.getState();
    s().recordView({ xLim: null, yLim: null }, { xLim: [1, 2], yLim: [3, 4] });
    expect([s().xStep, s().yStep]).toEqual([null, null]);
    s().backView();
    expect([s().xStep, s().yStep, s().xLim]).toEqual([0.5, 2, null]);
    s().forwardView();
    expect([s().xStep, s().yStep]).toEqual([null, null]);
    s().backView();
    expect([s().xStep, s().yStep]).toEqual([0.5, 2]);
  });
});
