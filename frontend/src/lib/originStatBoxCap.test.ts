// The automatic whisker cap of an Origin box page (ledger F-1485): `box_look.cap_pitch` is the cap as a share of the category pitch, the
// look holds it as a percent of the box (the app draws a box BOX_DEFAULTS.width percent of the slot), and the wire carries it as `cap`.

import { describe, expect, it } from "vitest";

import { boxLookWire } from "./boxLook";
import { boxLookSeed } from "./originStatMarks";

const look = { fill: "#669999", alpha: 1, edge: "#000000", whisker: "#000000", median: "#000000", outliers: "#000000" };
const all = (m: { box?: { seriesLooks?: unknown } } | undefined): Record<string, unknown> | undefined => (m?.box?.seriesLooks as Record<string, Record<string, unknown>> | undefined)?.["*"];

describe("boxLookSeed automatic cap", () => {
  it("makes the cap as long, in slots, as Origin's (0.1 of the pitch at BoxWidth 100)", () => {
    const got = all(boxLookSeed({ ...look, cap_pitch: 0.1 }, undefined));
    expect(got?.capLength).toBeCloseTo(16.67, 2); // 0.1 slot over a box 0.6 slot wide
    const w = boxLookWire(got as never, "#669999", false);
    expect(w.cap / 100 * w.width).toBeCloseTo(0.1, 3); // the cap in slots
  });
  it("scales with BoxWidth", () => {
    expect(all(boxLookSeed({ ...look, cap_pitch: 0.05 }, undefined))?.capLength).toBeCloseTo(8.33, 2);
  });
  it("leaves the app's cap where the file proved none, and refuses one longer than the box", () => {
    expect(all(boxLookSeed(look, undefined))).not.toHaveProperty("capLength");
    expect(all(boxLookSeed({ ...look, cap_pitch: 0 }, undefined))).not.toHaveProperty("capLength");
    expect(all(boxLookSeed({ ...look, cap_pitch: 0.7 }, undefined))).not.toHaveProperty("capLength");
  });
});

describe("boxLookSeed drawn box width (F-1500)", () => {
  it("draws the box at Origin's share of the pitch and keeps the cap as long as Origin's in slots", () => {
    const got = all(boxLookSeed({ ...look, cap_pitch: 0.08, box_frac: 0.512 }, undefined));
    expect(got?.width).toBeCloseTo(51.2, 2);
    expect(got?.capLength).toBeCloseTo(15.63, 2); // 0.08 slot over a box 0.512 slot wide
    const w = boxLookWire(got as never, "#669999", false);
    expect(w.width).toBeCloseTo(0.512, 3);
    expect(w.cap / 100 * w.width).toBeCloseTo(0.08, 3);
  });
  it("keeps the app's width where the file proved none or an impossible one", () => {
    expect(all(boxLookSeed(look, undefined))).not.toHaveProperty("width");
    expect(all(boxLookSeed({ ...look, box_frac: 0.01 }, undefined))).not.toHaveProperty("width");
    expect(all(boxLookSeed({ ...look, box_frac: 1.5 }, undefined))).not.toHaveProperty("width");
  });
});

