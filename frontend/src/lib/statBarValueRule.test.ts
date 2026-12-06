import { describe, expect, it } from "vitest";

import fixture from "../../../tests/fixtures/wire/stat_bar_values.json";
import { placeLabel, type BarValuePosition } from "./barValues";
import { liftOver, placeStatLabel, statValueText } from "./statBarValueRule";

describe("text and lift (shared fixture)", () => {
  it("writes 4 significant figures unless a format or decimals were chosen", () => {
    for (const c of fixture.text) expect(statValueText(c.v, c.fmt as "auto", c.digits ?? undefined), JSON.stringify(c)).toBe(c.expect);
  });
  it("lifts a label over the taller neighbour its span meets", () => {
    for (const c of fixture.lift) expect(liftOver(c.lo, c.hi, c.bottom, c.others), JSON.stringify(c)).toBe(c.expect);
  });
});

describe("placeStatLabel", () => {
  it("follows the shared fixture", () => {
    for (const c of fixture.place) {
      expect(placeStatLabel(c.position as BarValuePosition, { end: c.end, out: c.out, inner: c.inner, edge: c.edge, width: c.width }, c.along, c.across), JSON.stringify(c)).toEqual(c.expect);
    }
  });
  it("with no whisker, keeps the X-Y plot's own rule", () => {
    for (const position of ["outside", "inside", "centre", "foot"] as const) {
      for (const [length, width, room, along, across] of [[30, 20, 50, 10, 15], [12, 20, 50, 10, 15], [12, 20, 5, 10, 15], [40, 8, 50, 10, 15]] as const) {
        const got = placeStatLabel(position, { end: length, out: length, inner: length, edge: length + room, width }, along, across);
        const kind = got === null ? null : got.side === 0 ? "centre" : got.side === -1 ? "inside" : got.at > length ? "outside" : "foot";
        expect(kind, `${position} ${length}/${room}`).toBe(placeLabel(position, length, width, room, along, across));
      }
    }
  });
});
