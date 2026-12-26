// Paste intake over the clipboard shapes people have: what is refused, what is
// imported, what the result message counts, and that the app's own copy reads
// the way the grid paste does (the guard's apostrophe is not part of a name).

import { beforeEach, describe, expect, it, vi } from "vitest";

import { guessImportSettings, parseImportText } from "../lib/api";
import { payloadToTSV } from "../lib/clipboardExtras";
import { parseTableText } from "../lib/graphLayers";
import type { PlotPayload } from "../lib/plotdata";
import type { DataStruct } from "../lib/types";
import { pasteDataRun } from "./pasteDataRun";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";

vi.mock("../lib/api", async (orig) => ({ ...(await orig<object>()), guessImportSettings: vi.fn(), parseImportText: vi.fn() }));

/** A stand-in for the backend parser: header + delimited cells, first numeric-capable column as X. */
function parse(text: string): DataStruct {
  const rows = text.split(/\r\n|\n/).map((l) => l.trim()).filter(Boolean).map((l) => l.split(/\t|;|\s{2,}|,(?!\d)/));
  const header = rows[0].some((c) => Number.isNaN(Number(c.replace(",", ".")))) ? rows.shift()! : rows[0].map((_, i) => `Col${i + 1}`);
  const num = (c: string | undefined): number => Number((c ?? "").replace(",", ".") || NaN);
  return { time: rows.map((r) => num(r[0])), values: rows.map((r) => r.slice(1).map(num)), labels: header.slice(1), units: header.slice(1).map(() => ""), metadata: {} };
}

const added = () => useApp.getState().datasets;
const run = (text: string) => pasteDataRun(text, useApp.setState, useApp.getState);

beforeEach(() => {
  useApp.setState({ datasets: [], status: "" });
  useToasts.setState({ toasts: [] });
  vi.mocked(guessImportSettings).mockResolvedValue({});
  vi.mocked(parseImportText).mockReset().mockImplementation(async (t) => parse(t));
});

describe("paste intake", () => {
  it.each([
    ["words", "hello world\nthis is text"],
    ["prose with punctuation", "Meeting notes: call Bob, then Alice."],
    ["names only", "a\tb\nfoo\tbar"],
    ["prose with a digit in it", "see page two of chapter 3, then stop"],
  ])("creates nothing for %s", async (_name, text) => {
    await run(text);
    expect(added()).toHaveLength(0);
    expect(useApp.getState().status).toBe("Clipboard has no numeric table");
    expect(useToasts.getState().toasts.at(-1)?.msg).toBe("Clipboard has no numeric table");
  });

  it.each([
    ["tabs with a header", "T\tM\n1\t2\n3\t4", "2 rows, 2 columns"],
    ["commas", "x,y\n1,2\n3,4", "2 rows, 2 columns"],
    ["runs of spaces", "x   y\n1   2\n3   4", "2 rows, 2 columns"],
    ["Excel's CRLF block", "Field\tMoment\r\n100\t1.5E-3\r\n200\t2E-3\r\n", "2 rows, 2 columns"],
    ["decimal commas with tabs", "x\ty\n1,5\t2,25\n3,5\t4,75", "2 rows, 2 columns"],
    ["a web table of three columns", "A\tB\tC\n1\t30\t5\n2\t31\t6", "2 rows, 3 columns"],
    ["one row", "1\t2", "1 row, 2 columns"],
  ])("imports %s", async (_name, text, counted) => {
    await run(text);
    expect(added()).toHaveLength(1);
    expect(useApp.getState().status).toContain(counted);
  });

  it.each([
    ["bare numbers", "1\n2\n3", "3 rows, 1 column (row number as X)", [1, 2, 3]],
    ["under a header", "Intensity (a.u.)\n4\n5", "2 rows, 1 column (row number as X)", [4, 5]],
    ["decimal commas under a header", "Intensity\n1,5\n2,25", "2 rows, 1 column (row number as X)", [1.5, 2.25]],
    ["a single value", "5", "1 row, 1 column (row number as X)", [5]],
  ])("takes one column, %s, with the row number as X", async (_name, text, counted, ys) => {
    await run(text);
    expect(added()).toHaveLength(1);
    expect(useApp.getState().status).toContain(counted);
    const data = added()[0].data;
    expect(data.time[0]).toBe(1);
    expect(data.values.map((r) => r[0])).toEqual(ys);
  });

  it.each([
    ["a fully quoted CSV", '"x","y"\n"1","2"\n"3","4"'],
    ["Fortran D exponents", "x\ty\n1.5D-3\t2.5D-3"],
  ])("hands %s to the parser as pasted", async (_name, text) => {
    await run(text);
    expect(parseImportText).toHaveBeenCalledWith(text, {});
  });
});

describe("pasted text intake", () => {
  const sent = (): string[] => [
    ...vi.mocked(guessImportSettings).mock.calls.map((c) => c[0]),
    ...vi.mocked(parseImportText).mock.calls.map((c) => c[0]),
  ];
  beforeEach(() => {
    vi.mocked(guessImportSettings).mockClear();
  });

  it("keeps a copied column name as it was", async () => {
    const payload = { xLabel: "T", xUnit: "K", series: [{ label: "-dM/dT", unit: "emu/K" }], data: [[1, 3], [2, -4]] };
    const copied = payloadToTSV(payload as unknown as PlotPayload);
    expect(copied).toContain("'-dM/dT"); // what a spreadsheet gets
    await run(copied.replace(/\n/g, "\r\n"));
    expect(sent()).toHaveLength(2);
    for (const text of sent()) expect(text).toBe("T (K)\t-dM/dT (emu/K)\r\n1\t2\r\n3\t-4");
  });

  it("does the same for a single copied column and for a table layer's cells", async () => {
    await run("'+H (Oe)\n1\n2");
    expect(sent()[0]).toBe("Row\t+H (Oe)\n1\t1\n2\t2"); // one column gets its row numbers
    expect(parseTableText("'-ve\t'quoted'\n-1\tx")).toEqual([["-ve", "'quoted'"], ["-1", "x"]]);
  });
});

describe("pasted data is the user's", () => {
  it("is marked as read from outside, so the app may ask what it is", async () => {
    vi.mocked(guessImportSettings).mockResolvedValue({} as never);
    vi.mocked(parseImportText).mockImplementation(async (t: string) => parse(t));
    await run("Field\tMoment\n1\t2\n3\t4");
    expect(added()[0]?.importedAt).toBeTruthy();
  });
});
