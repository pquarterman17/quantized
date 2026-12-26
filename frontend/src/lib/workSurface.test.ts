import { describe, expect, it } from "vitest";

import { isWorkSurfaceWindow } from "./workSurface";

describe("isWorkSurfaceWindow", () => {
  it("is true for a graph window and the data window", () => {
    expect(isWorkSurfaceWindow("plot:w1")).toBe(true);
    expect(isWorkSurfaceWindow("data")).toBe(true);
  });

  // Menus return focus to a work surface: never to a side panel or a tool.
  it.each(["style", "analysis", "tool:peaks"])("is false for %s", (refId) => {
    expect(isWorkSurfaceWindow(refId)).toBe(false);
  });
});
