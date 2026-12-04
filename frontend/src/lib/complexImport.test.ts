// An Origin book's complex column (`origin_complex_imaginary`, keyed by short name) becomes a complex column; and a complex
// column goes out of the file exports as the pair the formats know (W23). The shape is the one the `.opj` reader builds
// (tests/test_io_origin_opj_typed.py: a complex column "J" over a book with names A..J).

import { describe, expect, it } from "vitest";

import { complexPart, imagColumn } from "./complexColumn";
import { expandComplexForExport } from "./complexConvert";
import { complexFromOrigin } from "./complexImport";
import { unmaskedForExport } from "./liveErrorRoles";
import { maskedValue } from "./cellMask";
import type { Dataset } from "./types";

const book = (imag: (number | null)[], re = [1.5, -1.5, 2]): Dataset => ({
  id: "b", name: "Book1",
  data: {
    time: [1, 2, 3], values: re.map((v) => [10, v]), labels: ["B", "J"], units: ["", "V"],
    metadata: { origin_column_names: ["B", "J"], origin_complex_imaginary: { J: imag } },
  },
});

describe("Origin complex columns on the way in", () => {
  it("the pair becomes a complex column named Re(J), typed, with the imaginary part in the sidecar", () => {
    const r = complexFromOrigin(book([0.5, 3.5, -1]))!;
    expect(r.columns).toBe(1);
    expect(r.ds.data.labels).toEqual(["B", "Re(J)"]);
    expect(r.ds.columnProps?.[1]?.type).toBe("complex");
    expect(imagColumn(r.ds.data, 1)).toEqual([0.5, 3.5, -1]);
    expect(r.ds.data.metadata?.origin_complex_imaginary).toBeUndefined();
    expect(complexPart(r.ds.data, 1, "abs")[0]).toBeCloseTo(Math.hypot(1.5, 0.5), 12);
    expect(complexFromOrigin(r.ds)).toBeNull(); // done: nothing left to convert
  });
  it("a real number with no imaginary partner is masked, not lost; an imaginary number with no real part is counted", () => {
    const r = complexFromOrigin(book([0.5, null, 1], [1.5, -1.5, Number.NaN]))!;
    expect(r.maskedReal).toBe(1);
    expect(r.droppedImaginary).toBe(1);
    expect(r.ds.data.values[1][1]).toBeNaN();
    expect(maskedValue(r.ds.data, 1, 1)).toBe(-1.5); // the real number waits in the masked-cell sidecar
    expect(complexPart(r.ds.data, 1, "re")[1]).toBeNaN();
  });
  it("a book with no complex column, or a key with no channel, is left alone", () => {
    expect(complexFromOrigin({ ...book([1]), data: { ...book([1]).data, metadata: {} } })).toBeNull();
    const odd = book([1]);
    odd.data.metadata = { origin_column_names: ["B", "J"], origin_complex_imaginary: { Z: [1] } };
    expect(complexFromOrigin(odd)).toBeNull();
  });
});

describe("a complex column in a file export", () => {
  it("goes out as the pair: Re(Z) where it stands and Im(Z) after the last channel; nothing moves; the sidecar stays inside", () => {
    const ds = complexFromOrigin(book([0.5, 3.5, -1]))!.ds;
    const out = unmaskedForExport(ds.data, ds.columnProps);
    expect(out.labels).toEqual(["B", "Re(J)", "Im(J)"]);
    expect(out.values.map((r) => r[2])).toEqual([0.5, 3.5, -1]);
    expect(out.values.map((r) => r[1])).toEqual([1.5, -1.5, 2]);
    expect(out.units).toEqual(["", "V", "V"]);
    expect(out.metadata?.origin_column_names).toEqual(["B", "J", "Im(J)"]); // lists that line up with the channels still do
    expect(out.metadata?.__quantized_imaginary).toBeUndefined();
    expect(expandComplexForExport(ds.data, undefined)).toBe(ds.data);
  });
});

describe("a reshape of a sheet with a complex column", () => {
  it("says the imaginary part is not carried, before the new sheet is made", async () => {
    const { analyzeStack, analyzeTranspose } = await import("./transformWarnings");
    const ds = complexFromOrigin(book([0.5, 3.5, -1]))!.ds;
    for (const w of [analyzeStack(ds.data, [0, 1]), analyzeTranspose(ds.data)]) {
      expect(w.some((x) => /Re\(J\) is a complex column: the imaginary part is not carried/.test(x.text))).toBe(true);
    }
  });
});
