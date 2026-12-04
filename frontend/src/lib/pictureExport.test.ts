import { describe, expect, it } from "vitest";

import { readPicture } from "./picture";
import { pictureFigureBody } from "./pictureExport";

const block = (over: Record<string, unknown> = {}) =>
  readPicture({ picture: { v: 1, png: "iVBORw0KGgo=", width: 400, height: 300, shownWidth: 400, shownHeight: 300, mode: "RGB", notes: [], x: [0, 45], y: [0, 30], scaleBar: { corner: "tl", color: "#ffffff" }, ...over } })!;
const body = (over: Record<string, unknown> = {}) => pictureFigureBody(block(over), { fmt: "png", style: "default", title: "", filename: "p" });

describe("the picture figure body", () => {
  it("the scale bar's unit is the X unit, whatever it was when the bar was switched on", () => {
    expect(body({ xUnit: "nm", yUnit: "nm" }).scale_bar?.unit).toBe("nm");
    expect(body({ xUnit: "µm", yUnit: "µm" }).scale_bar?.unit).toBe("µm");
    expect(body({ xUnit: "", yUnit: "" }).scale_bar?.unit).toBe("");
    expect(body().scale_bar?.unit).toBe("px");
  });
  it("titles carry their own axis's unit, and none when it is removed", () => {
    const b = body({ xUnit: "nm", yUnit: "s" });
    expect([b.x_label, b.y_label]).toEqual(["X (nm)", "Y (s)"]);
    expect(body({ xUnit: "", yUnit: "" }).x_label).toBe("X");
  });
  it("sends no bar when X and Y have different units", () => {
    expect(body({ xUnit: "nm" })).not.toHaveProperty("scale_bar");
  });
});
