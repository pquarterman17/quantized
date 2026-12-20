import { describe, expect, it } from "vitest";
import { splitNameTail } from "./nameTail";

describe("splitNameTail", () => {
  it("leaves a short name whole", () => {
    expect(splitNameTail("sample_000_T100K.csv")).toEqual({ head: "sample_000_T100K.csv", tail: "" });
  });
  it("keeps the distinguishing end of a long name, cut at a separator", () => {
    const { head, tail } = splitNameTail("FeCoB_20nm_MvsH_inplane_sample_004_T300K_runb.csv");
    expect(head + tail).toBe("FeCoB_20nm_MvsH_inplane_sample_004_T300K_runb.csv");
    expect(tail).toBe("_T300K_runb.csv");
    expect(tail.length).toBeLessThanOrEqual(16);
  });
  it("keeps a sheet's own name whole, not the file's extension", () => {
    expect(splitNameTail("example_compound_file.jdx:Spectrum 2")).toEqual({ head: "example_compound_file.jdx", tail: ":Spectrum 2" });
    expect(splitNameTail("a_long_workbook_name_2026.xlsx:B")).toEqual({ head: "a_long_workbook_name_2026.xlsx", tail: ":B" });
    // a sheet name longer than the tail is still cut in the middle
    const long = splitNameTail("run.xlsx:calibration_before_annealing_T300K");
    expect(long.head + long.tail).toBe("run.xlsx:calibration_before_annealing_T300K");
    expect(long.tail.length).toBeLessThanOrEqual(16);
  });
  it("always reassembles to the original, separators or not", () => {
    for (const n of ["averyveryverylongnamewithoutanyseparatorshere.dat", "a b c d e f g h i j k l m n o p q r s t"]) {
      const { head, tail } = splitNameTail(n);
      expect(head + tail).toBe(n);
      expect(tail.length).toBeGreaterThanOrEqual(8);
    }
  });
});
