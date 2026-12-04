import { describe, expect, it, vi } from "vitest";

import type { DataStruct, Dataset } from "./types";

const fetchBookData = vi.fn();
vi.mock("./api", () => ({
  fetchBookData: (...args: unknown[]) => fetchBookData(...args),
}));

const { datasetBookId, findBook, holdsFileRows, reimportColumnsChanged, reimportIsAppend, reimportShapeChanged, resolveFreshData } =
  await import("./reimport");

function ds(over: Partial<Dataset> = {}): Dataset {
  return {
    id: "a",
    name: "sample.dat",
    data: {
      time: [0, 1, 2],
      values: [[10], [20], [30]],
      labels: ["m"],
      units: ["emu"],
      metadata: {},
    },
    ...over,
  };
}

const struct = (over: Partial<DataStruct> = {}): DataStruct => ({
  time: [0, 1, 2],
  values: [[11], [21], [31]],
  labels: ["m"],
  units: ["emu"],
  metadata: {},
  ...over,
});

describe("datasetBookId", () => {
  it("reads metadata.origin_book when present", () => {
    expect(datasetBookId(ds({ data: { ...ds().data, metadata: { origin_book: "Book4" } } }))).toBe("Book4");
  });

  it("is null for a non-Origin dataset", () => {
    expect(datasetBookId(ds())).toBeNull();
  });
});

describe("findBook", () => {
  it("finds a primary marker by id", () => {
    const fresh = struct({
      books: [{ lazy: false, primary: true, id: "Book1", labels: ["m"], units: ["emu"], metadata: {}, rows: 3, cols: 1 }],
    });
    expect((findBook(fresh, "Book1") as { id: string }).id).toBe("Book1");
  });

  it("finds an inline book (a moved sheet is sent loaded) by origin_book", () => {
    const inline = struct({ metadata: { origin_book: "Book3" } });
    expect(findBook(struct({ books: [inline] }), "Book3")).toBe(inline);
  });

  it("returns undefined when the book no longer exists", () => {
    const fresh = struct({ books: [] });
    expect(findBook(fresh, "Book9")).toBeUndefined();
  });
});

describe("reimportShapeChanged", () => {
  it("is false when rows and base columns match", () => {
    expect(reimportShapeChanged(ds(), struct())).toBe(false);
  });

  it("is true on a row-count change", () => {
    expect(reimportShapeChanged(ds(), struct({ time: [0, 1], values: [[1], [2]] }))).toBe(true);
  });

  it("is true on a column-count change", () => {
    expect(
      reimportShapeChanged(ds(), struct({ labels: ["m", "T"], units: ["emu", "K"], values: [[1, 2], [3, 4], [5, 6]] })),
    ).toBe(true);
  });

  it("compares against BASE columns, ignoring the dataset's own computed formula columns", () => {
    const withFormula = ds({
      data: {
        time: [0, 1, 2],
        values: [[10, 100], [20, 200], [30, 300]],
        labels: ["m", "computed"],
        units: ["emu", ""],
        metadata: {},
      },
      formulas: [{ name: "computed", expr: "A*10" }],
    });
    // fresh raw has only the ONE base column — matches once the formula
    // column is excluded from the comparison.
    expect(reimportShapeChanged(withFormula, struct())).toBe(false);
  });
});

describe("reimportColumnsChanged", () => {
  it("is true when the count matches but the label SEQUENCE is reordered", () => {
    const base = ds({ data: { ...ds().data, labels: ["A", "B"], units: ["", ""], values: [[1, 2], [3, 4], [5, 6]] } });
    const fresh = struct({ labels: ["B", "A"], units: ["", ""], values: [[2, 1], [4, 3], [6, 5]] });
    expect(reimportColumnsChanged(base, fresh)).toBe(true);
  });

  it("is true when the count matches but one label was renamed", () => {
    const base = ds({ data: { ...ds().data, labels: ["A", "B"], units: ["", ""], values: [[1, 2], [3, 4], [5, 6]] } });
    const fresh = struct({ labels: ["A", "C"], units: ["", ""], values: [[1, 2], [3, 4], [5, 6]] });
    expect(reimportColumnsChanged(base, fresh)).toBe(true);
  });

  it("is false when the label sequence is identical", () => {
    const base = ds({ data: { ...ds().data, labels: ["A", "B"], units: ["", ""], values: [[1, 2], [3, 4], [5, 6]] } });
    const fresh = struct({ labels: ["A", "B"], units: ["", ""], values: [[1, 2], [3, 4], [5, 6]] });
    expect(reimportColumnsChanged(base, fresh)).toBe(false);
  });

  it("excludes the base dataset's own computed-formula columns from the label comparison, exactly like the count path", () => {
    const withFormula = ds({
      data: {
        time: [0, 1, 2],
        values: [[1, 2, 10], [3, 4, 30], [5, 6, 50]],
        labels: ["A", "B", "computed"],
        units: ["", "", ""],
        metadata: {},
      },
      formulas: [{ name: "computed", expr: "A*10" }],
    });
    // fresh has only the two BASE columns, unchanged — must read as
    // unchanged once the trailing formula column is excluded.
    const freshSame = struct({ labels: ["A", "B"], units: ["", ""], values: [[1, 2], [3, 4], [5, 6]] });
    expect(reimportColumnsChanged(withFormula, freshSame)).toBe(false);

    // A genuine rename of a BASE column must still be caught even though a
    // formula column is present.
    const freshRenamed = struct({ labels: ["A", "Z"], units: ["", ""], values: [[1, 2], [3, 4], [5, 6]] });
    expect(reimportColumnsChanged(withFormula, freshRenamed)).toBe(true);
  });

  it("is true on a designation mismatch even when labels are identical, when both sides carry column_designations", () => {
    const base = ds({
      data: {
        time: [0, 1, 2],
        values: [[1, 2], [3, 4], [5, 6]],
        labels: ["A", "B"],
        units: ["", ""],
        metadata: { origin_column_names: ["A", "B"], column_designations: { A: "X", B: "Y" } },
      },
    });
    // Same labels, same positions -- but Origin now designates A as Y and B
    // as X (a re-designation in Origin without renaming or reordering).
    const fresh = struct({
      labels: ["A", "B"],
      units: ["", ""],
      values: [[1, 2], [3, 4], [5, 6]],
      metadata: { origin_column_names: ["A", "B"], column_designations: { A: "Y", B: "X" } },
    });
    expect(reimportColumnsChanged(base, fresh)).toBe(true);
  });

  it("does not fabricate a designation mismatch when only one side carries column_designations", () => {
    const base = ds({
      data: {
        time: [0, 1, 2],
        values: [[1, 2], [3, 4], [5, 6]],
        labels: ["A", "B"],
        units: ["", ""],
        metadata: { origin_column_names: ["A", "B"], column_designations: { A: "X", B: "Y" } },
      },
    });
    // Fresh carries no designation metadata at all (e.g. re-imported as a
    // plain ASCII file) -- identical labels must read as unchanged, not as
    // a designation mismatch against absent data.
    const fresh = struct({ labels: ["A", "B"], units: ["", ""], values: [[1, 2], [3, 4], [5, 6]], metadata: {} });
    expect(reimportColumnsChanged(base, fresh)).toBe(false);
  });
});

describe("resolveFreshData", () => {
  it("preserves categorical levels and order while removing project envelopes", async () => {
    const categorical = {
      ...struct(),
      values: [[10, 0], [20, 1], [30, 0]],
      labels: ["m", "Phase"],
      units: ["emu", ""],
      cat_levels: { 1: ["alpha", "beta"] },
      level_order: { 1: [1, 0] },
      figures: [],
      origin_fidelity: { version: 1, figures: {} },
    } as unknown as DataStruct;

    const result = await resolveFreshData(ds(), categorical);

    expect(result.cat_levels).toEqual({ 1: ["alpha", "beta"] });
    expect(result.level_order).toEqual({ 1: [1, 0] });
    expect("figures" in result).toBe(false);
    expect("origin_fidelity" in result).toBe(false);
  });

  it("returns the fresh top-level data for a non-Origin dataset", async () => {
    const fresh = struct();
    const result = await resolveFreshData(ds(), fresh);
    expect(result).toEqual({ time: fresh.time, values: fresh.values, labels: fresh.labels, units: fresh.units, metadata: fresh.metadata });
    expect(fetchBookData).not.toHaveBeenCalled();
  });

  it("matches a primary book marker inline (no fetch needed)", async () => {
    const bookDs = ds({ data: { ...ds().data, metadata: { origin_book: "Book1" } } });
    const fresh = struct({
      books: [
        { lazy: false, primary: true, id: "Book1", labels: ["x"], units: ["V"], metadata: { origin_book: "Book1" }, rows: 3, cols: 1 },
      ],
    });
    const result = await resolveFreshData(bookDs, fresh);
    expect(result.labels).toEqual(["x"]);
    expect(fetchBookData).not.toHaveBeenCalled();
  });

  it("fetches a lazy (non-primary) book's full data via the book source", async () => {
    const bookDs = ds({ data: { ...ds().data, metadata: { origin_book: "Book2" } } });
    const fresh = struct({
      book_source: { kind: "path", path: "/data/proj.opj" },
      books: [
        {
          lazy: true,
          id: "Book2",
          labels: ["y"],
          units: ["Oe"],
          metadata: {},
          rows: 500,
          cols: 1,
          preview: { time: [0], values: [[1]] },
        },
      ],
    });
    const full = struct({ labels: ["y"], values: [[7], [8], [9]] });
    fetchBookData.mockResolvedValueOnce(full);
    const result = await resolveFreshData(bookDs, fresh);
    expect(fetchBookData).toHaveBeenCalledWith({
      kind: "path",
      path: "/data/proj.opj",
      bookId: "Book2",
      rows: 500,
      cols: 1,
    });
    expect(result).toBe(full);
  });

  // F-590: a dataset holding the file's old channel order is read again in that order.
  const sheetBook = (primary: boolean, names: string[]) =>
    primary
      ? { lazy: false as const, primary: true as const, id: "Book2", labels: names, units: names.map(() => ""), metadata: { origin_column_names: names, origin_channel_order: "sheet" }, rows: 3, cols: 3 }
      : { lazy: true as const, id: "Book2", labels: names, units: names.map(() => ""), metadata: { origin_column_names: names, origin_channel_order: "sheet" }, rows: 3, cols: 3, preview: { time: [0], values: [[1]] } };
  const oldDs = (names: string[], stamp?: string) =>
    ds({ data: { ...ds().data, metadata: { origin_book: "Book2", origin_column_names: names, ...(stamp && { origin_channel_order: stamp }) } } });

  it("asks for the file's order, for a lazy and for a primary book, when an old dataset's channels moved", async () => {
    for (const primary of [false, true]) {
      fetchBookData.mockClear();
      const full = struct({ labels: ["B", "D", "C"] });
      fetchBookData.mockResolvedValueOnce(full);
      const fresh = struct({ book_source: { kind: "path", path: "/p.opju" }, books: [sheetBook(primary, ["B", "C", "D"])] });
      expect(await resolveFreshData(oldDs(["B", "D", "C"]), fresh)).toBe(full);
      expect(fetchBookData).toHaveBeenCalledWith({ kind: "path", path: "/p.opju", bookId: "Book2", rows: 3, cols: 3, fileOrder: true });
    }
  });

  it("asks for the file's order through the source path for a single-book project", async () => {
    const full = struct({ labels: ["B", "D", "C"] });
    fetchBookData.mockResolvedValueOnce(full);
    const old = { ...oldDs(["B", "D", "C"]), source: { kind: "path" as const, path: "/p.opju" } };
    const fresh = struct({ labels: ["B", "C", "D"], metadata: { origin_book: "Book2", origin_column_names: ["B", "C", "D"], origin_channel_order: "sheet" } });
    expect(await resolveFreshData(old, fresh)).toBe(full);
    expect(fetchBookData).toHaveBeenCalledWith({ kind: "path", path: "/p.opju", bookId: "Book2", rows: 3, cols: 3, fileOrder: true });
  });

  it("reads an inline moved book as it is, or in the file's order for an old dataset", async () => {
    const inline = struct({ labels: ["B", "C", "D"], metadata: { origin_book: "Book2", origin_column_names: ["B", "C", "D"], origin_channel_order: "sheet", origin_channels_moved: true } });
    const fresh = struct({ book_source: { kind: "path", path: "/p.opju" }, books: [inline] });
    expect(await resolveFreshData(oldDs(["B", "C", "D"], "sheet"), fresh)).toEqual({ ...inline, books: undefined });
    const full = struct({ labels: ["B", "D", "C"] });
    fetchBookData.mockResolvedValueOnce(full);
    expect(await resolveFreshData(oldDs(["B", "D", "C"]), fresh)).toBe(full);
    expect(fetchBookData).toHaveBeenCalledWith({ kind: "path", path: "/p.opju", bookId: "Book2", rows: 3, cols: 3, fileOrder: true });
  });

  // F-781: a dataset from before date columns were converted holds day numbers: its re-read asks for them.
  it("asks for the day numbers when an old dataset's book now has converted date columns", async () => {
    const withDates = (primary: boolean) => {
      const b = sheetBook(primary, ["B", "C"]);
      return { ...b, metadata: { ...b.metadata, origin_dates: { converted: ["A"], kept: {} } } };
    };
    for (const primary of [false, true]) {
      fetchBookData.mockClear();
      const full = struct({ labels: ["B", "C"] });
      fetchBookData.mockResolvedValueOnce(full);
      const fresh = struct({ book_source: { kind: "path", path: "/p.opju" }, books: [withDates(primary)] });
      const old = oldDs(["B", "C"], "sheet");
      expect(await resolveFreshData(old, fresh)).toBe(full);
      expect(fetchBookData).toHaveBeenCalledWith({ kind: "path", path: "/p.opju", bookId: "Book2", rows: 3, cols: 3, rawDates: true });
      fetchBookData.mockClear();
      const current = ds({ data: { ...old.data, metadata: { ...old.data.metadata, origin_dates: { converted: ["A"], kept: {} } } } });
      await resolveFreshData(current, fresh);
      expect(fetchBookData.mock.calls.some(([src]) => (src as { rawDates?: boolean }).rawDates)).toBe(false); // this release's dataset is read as it is
    }
  });

  it("does not ask when the order is the same, or the dataset is already in the sheet's order", async () => {
    const fresh = struct({ book_source: { kind: "path", path: "/p.opju" }, books: [sheetBook(true, ["B", "C", "D"])] });
    expect((await resolveFreshData(oldDs(["B", "C", "D"]), fresh)).labels).toEqual(["B", "C", "D"]);
    expect((await resolveFreshData(oldDs(["B", "D", "C"], "sheet"), fresh)).labels).toEqual(["B", "C", "D"]);
    expect(fetchBookData).not.toHaveBeenCalled();
  });

  it("throws when the dataset's book no longer exists in the refreshed file", async () => {
    const bookDs = ds({ data: { ...ds().data, metadata: { origin_book: "Book9" } } });
    const fresh = struct({
      books: [
        { lazy: false, primary: true, id: "Book1", labels: ["m"], units: ["emu"], metadata: {}, rows: 3, cols: 1 },
      ],
    });
    await expect(resolveFreshData(bookDs, fresh)).rejects.toThrow(/no longer exists/);
  });

  it("throws when a lazy book's file is missing its book source reference", async () => {
    const bookDs = ds({ data: { ...ds().data, metadata: { origin_book: "Book2" } } });
    const fresh = struct({
      books: [
        { lazy: true, id: "Book2", labels: ["y"], units: ["Oe"], metadata: {}, rows: 500, cols: 1, preview: { time: [0], values: [[1]] } },
      ],
    });
    await expect(resolveFreshData(bookDs, fresh)).rejects.toThrow(/book source/);
  });
});

describe("reimportIsAppend", () => {
  const fresh = (vals: number[]): DataStruct => ({ time: vals.map((_, i) => i), values: vals.map((v) => [v]), labels: ["m"], units: [""], metadata: {} });
  it("a file that only gained rows is an append; a changed or shorter one is not", () => {
    expect(reimportIsAppend(ds(), fresh([10, 20, 30, 40]))).toBe(true);
    expect(reimportIsAppend(ds(), fresh([10, 21, 30, 40]))).toBe(false);
    expect(reimportIsAppend(ds(), fresh([10, 20]))).toBe(false);
  });
  it("compares against `base` (the rows last read) so a hand-edited cell is not a reshape", () => {
    const edited = ds({ data: { ...ds().data, values: [[10], [999], [30]] } });
    expect(reimportIsAppend(edited, fresh([10, 20, 30, 40]))).toBe(false);
    expect(reimportIsAppend(edited, fresh([10, 20, 30, 40]), ds().data)).toBe(true);
  });
  it("a row deleted here is not an append, even against `base`; a changed LAST row is with skipLast", () => {
    const deleted = ds({ data: { ...ds().data, time: [0, 1], values: [[10], [30]] } });
    expect(reimportIsAppend(deleted, fresh([10, 20, 30, 40]), ds().data)).toBe(false);
    expect(reimportIsAppend(ds(), fresh([10, 20, 33, 40]))).toBe(false);
    expect(reimportIsAppend(ds(), fresh([10, 20, 33, 40]), undefined, true)).toBe(true);
  });
});

describe("holdsFileRows", () => {
  const file: DataStruct = { time: [0, 1], values: [[0], [1]], labels: ["G"], units: [""], metadata: {}, cat_levels: { 0: ["A", "B"] } };
  it("a renamed level is an edit; a formula output's own levels (Recode) and the level order are not", () => {
    expect(holdsFileRows(ds({ data: { ...file, cat_levels: { 0: ["Alpha", "B"] } } }), file)).toBe(false);
    const withRecode = ds({
      data: { ...file, labels: ["G", "R"], units: ["", ""], values: [[0, 1], [1, 0]], cat_levels: { 0: ["A", "B"], 1: ["x", "y"] }, level_order: { 0: [1, 0] } },
      formulas: [{ name: "R", expr: "recode", deps: [] } as never],
    });
    expect(holdsFileRows(withRecode, file)).toBe(true);
  });
});
