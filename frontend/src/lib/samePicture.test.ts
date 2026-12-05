// Screen == export for three small things; the export side is tests/test_export_same_picture.py, same wire file.
import { describe, expect, it } from "vitest";

import wire from "../../../tests/fixtures/wire/same_picture.json";
import { defaultRot } from "./titleLook";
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
});
