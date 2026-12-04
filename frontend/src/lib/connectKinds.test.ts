import { describe, expect, it } from "vitest";

import { CONNECT_CHOICES, connectChoiceOf, connectPatch, type ConnectChoice } from "./connectKinds";
import { cleanLineStyle } from "./lineStyleSanitize";
import type { SeriesStyle } from "./types";

const apply = (style: SeriesStyle, choice: ConnectChoice): SeriesStyle => {
  const next: SeriesStyle = { ...style, ...connectPatch(choice, style) };
  for (const k of Object.keys(next) as (keyof SeriesStyle)[]) if (next[k] === undefined) delete next[k];
  return next;
};

describe("the Connect choice reads and writes the keys that already existed", () => {
  it("every choice round-trips through the style", () => {
    for (const { value } of CONNECT_CHOICES) {
      expect(connectChoiceOf(apply({ color: "#123456", line: "dashed" }, value)), value).toBe(value);
    }
  });

  it("an older style reads as its choice: a step key, a spline, a scatter", () => {
    expect(connectChoiceOf({ step: "mid" })).toBe("step-mid");
    expect(connectChoiceOf({ connect: "spline" })).toBe("spline");
    expect(connectChoiceOf({ width: 0, marker: true })).toBe("none");
    expect(connectChoiceOf({})).toBe("straight");
  });

  it("switching kind clears the other key and leaves the neighbours alone", () => {
    const s = apply({ color: "#123456", width: 2, step: "post", marker: true }, "monotone");
    expect(s).toEqual({ color: "#123456", width: 2, marker: true, connect: "monotone" });
    expect(apply(s, "step-pre")).toEqual({ color: "#123456", width: 2, marker: true, step: "pre" });
    expect(apply(s, "straight")).toEqual({ color: "#123456", width: 2, marker: true });
  });

  it("none is the Scatter preset and leaving it gives the line back", () => {
    const none = apply({ color: "#123456", connect: "spline" }, "none");
    expect(none).toEqual({ color: "#123456", width: 0, marker: true });
    expect(apply(none, "spline")).toEqual({ color: "#123456", marker: true, connect: "spline" });
  });

  it("a saved kind this build cannot draw is dropped on load", () => {
    expect(cleanLineStyle({ connect: "wavelet" as never, color: "#000" })).toEqual({ color: "#000" });
    expect(cleanLineStyle({ connect: "bspline" })).toEqual({ connect: "bspline" });
  });
});
