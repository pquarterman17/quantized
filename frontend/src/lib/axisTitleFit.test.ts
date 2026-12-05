import { describe, expect, it } from "vitest";
import { axisTitleFitPlugin } from "./axisTitleFit";

type Drawer = (u: never) => void;
const run = (label: string, side: number, span: number, textW: number) => {
  const axis = { show: true, side, label, labelFont: ["bold 20px sans-serif", 20] };
  const u = { axes: [axis], bbox: { width: side % 2 ? 10 : span, height: side % 2 ? span : 10 }, ctx: { font: "", measureText: () => ({ width: textW }) } };
  const hook = axisTitleFitPlugin().hooks.drawClear as unknown as Drawer;
  hook(u as never);
  return axis.labelFont[0];
};

describe("axisTitleFitPlugin", () => {
  it("leaves a title that fits at its own size", () => expect(run("Field", 3, 400, 100)).toBe("bold 20px sans-serif"));
  it("sets a title longer than its axis smaller, in proportion", () => expect(run("A long title", 3, 300, 400)).toBe("bold 15.00px sans-serif"));
  it("never goes under 60 %", () => expect(run("A very long title", 2, 100, 1000)).toBe("bold 12.00px sans-serif"));
});
