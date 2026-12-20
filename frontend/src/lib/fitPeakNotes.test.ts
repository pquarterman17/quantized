import { describe, expect, it } from "vitest";

import { peakRangeNotes, peakRangeTexts } from "./fitPeakNotes";

const note = { code: "peak-centre-outside-range", peak: null, param: "μ", value: 343, lo: 0, hi: 10, text: "centre 343 outside" };

describe("peakRangeNotes", () => {
  it("reads both spellings, drops malformed entries, and reads a sentence once", () => {
    expect(peakRangeNotes({ peakRangeNotes: [note, { text: 1 }, null] })).toEqual([note]);
    expect(peakRangeNotes({ peak_range_notes: [note] })).toEqual([note]);
    expect(peakRangeNotes(null)).toEqual([]);
    expect(peakRangeTexts({ peakRangeNotes: [note] }, { peakRangeNotes: [note] })).toEqual(["centre 343 outside"]);
  });
});
