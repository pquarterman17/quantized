// The Library's "frozen on" date is the viewer's LOCAL calendar day, not the UTC day of the stamp.
import { afterEach, describe, expect, it } from "vitest";

import { frozenFigureNote, frozenOnDate } from "./figureRangeFrozen";
import type { FigureDocument } from "./figureDocument";

const doc = (frozenAt?: string): FigureDocument => ({ data: { mode: "frozen", snapshot: undefined, ...(frozenAt ? { frozenAt } : {}) }, plot: { view: {} } }) as unknown as FigureDocument;
const TZ0 = process.env.TZ;
afterEach(() => { if (TZ0 === undefined) delete process.env.TZ; else process.env.TZ = TZ0; });

describe("frozenOnDate", () => {
  it("just after midnight UTC, west of Greenwich, is still the evening before", () => {
    process.env.TZ = "America/Los_Angeles"; // UTC-8 in November
    expect(new Date("2026-11-28T00:30:00.000Z").getHours()).toBe(16); // the zone really took effect
    expect(frozenOnDate(doc("2026-11-28T00:30:00.000Z"))).toBe("2026-11-27");
    expect(frozenFigureNote(doc("2026-11-28T00:30:00.000Z"))).toBe("frozen on 2026-11-27");
  });

  it("east of Greenwich the late UTC evening is already the next day; in UTC it is the stamp's own day", () => {
    process.env.TZ = "Pacific/Auckland"; // UTC+13 in November
    expect(frozenOnDate(doc("2026-11-28T23:30:00.000Z"))).toBe("2026-11-29");
    process.env.TZ = "UTC";
    expect(frozenOnDate(doc("2026-11-28T23:30:00.000Z"))).toBe("2026-11-28");
  });

  it("a bare date is shown as written, and a missing or unreadable one is none", () => {
    process.env.TZ = "America/Los_Angeles";
    expect(frozenOnDate(doc("2026-11-28"))).toBe("2026-11-28");
    expect(frozenOnDate(doc())).toBeNull();
    expect(frozenOnDate(doc("not a date"))).toBeNull();
  });
});
