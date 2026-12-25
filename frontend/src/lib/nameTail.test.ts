import { describe, expect, it } from "vitest";
import { splitNameTail } from "./nameSplit";
import { EXTENSION } from "./nameTail";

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

  it("keeps a short name's bracket, which is all that tells sheets apart", () => {
    expect(splitNameTail("FitBook (Beta)")).toEqual({ head: "FitBook", tail: " (Beta)" });
    expect(splitNameTail("Book1 (ZFC)")).toEqual({ head: "Book1 (ZFC)", tail: "" }); // fits any row
  });
  it("never cuts a label at a decimal point", () => {
    expect(splitNameTail("same3:FitLine — R²=0.99986 (overlay)").tail).toBe(" (overlay)");
    expect(splitNameTail("film_annealed_field_cooled_0.5T").tail).toBe("_cooled_0.5T");
  });
  it("strips a file extension, never the digits after a decimal point", () => {
    const stem = (n: string) => n.replace(EXTENSION, "");
    expect(stem("run.dat")).toBe("run");
    expect(stem("scan 2.xrdml")).toBe("scan 2");
    expect(stem("image.000")).toBe("image");
    for (const kept of ["FitLine — R²=0.99986 (overlay)", "R²=0.88687", "run_1.5K", "0.5 mm film", "M vs. H"]) {
      expect(stem(kept)).toBe(kept);
    }
  });
  it("is the only extension pattern in the app: a hand-written one cuts at decimals", () => {
    const sources = import.meta.glob("../**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
    const raw = String.raw`.replace(/\.[^.]+$/, "")`;
    const offenders = Object.entries(sources)
      .filter(([path]) => !path.includes(".test."))
      .filter(([, text]) => text.split("\n").some((l) => l.includes(raw) && !/^\s*(\*|\/\/)/.test(l)))
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });
});

