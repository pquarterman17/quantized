// Screen == export for three small things; the export side is tests/test_export_same_picture.py, same wire file.
import { describe, expect, it } from "vitest";

import wire from "../../../tests/fixtures/wire/same_picture.json";
import { defaultRot } from "./titleLook";
import { turnEndIn } from "./uplotOpts";
import { weightOf } from "./uplotTitleLook";

describe("same picture, screen side", () => {
  it("a right Y title reads downward, as the export draws it", () => {
    expect(defaultRot("y2")).toBe(wire.right_title.screen_rotation);
    expect(defaultRot("y")).toBe(90);
  });
  it("an axis title is regular weight until Bold is ticked", () => {
    expect(weightOf(undefined, "400")).toBe(wire.axis_title_weight.screen);
    expect(weightOf({ bold: true }, "400")).toBe("700");
  });
  it("beside a right axis the last X number is padded inward; the others and a one-digit end are left alone", () => {
    const f = turnEndIn(((_u: unknown, sp: number[]) => sp.map(String)) as never);
    const u = { scales: { x: { max: 10 } } } as never;
    expect(f(u, [0, 5, 10], 0, 0, 0)).toEqual(["0", "5", "10  "]);
    expect(f({ scales: { x: { max: 9 } } } as never, [0, 9], 0, 0, 0)).toEqual(["0", "9"]);
  });
});
