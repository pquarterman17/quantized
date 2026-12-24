// "Paste as new dataset" reads the app's own copy the way the grid paste does:
// the guard's apostrophe is not part of a name.
import { beforeEach, describe, expect, it, vi } from "vitest";

const sent: string[] = [];
vi.mock("../lib/api", async (load) => ({
  ...(await load<typeof import("../lib/api")>()),
  guessImportSettings: vi.fn(async (text: string) => {
    sent.push(text);
    return {};
  }),
  parseImportText: vi.fn(async (text: string) => {
    sent.push(text);
    return { time: [1], values: [[2]], labels: ["y"], units: [""], metadata: {} };
  }),
}));

import { payloadToTSV } from "../lib/clipboardExtras";
import { parseTableText } from "../lib/graphLayers";
import type { PlotPayload } from "../lib/plotdata";
import { pasteDataRun } from "./pasteDataRun";
import { useApp } from "./useApp";

describe("pasted text intake", () => {
  beforeEach(() => {
    sent.length = 0;
  });

  it("keeps a copied column name as it was", async () => {
    const payload = { xLabel: "T", xUnit: "K", series: [{ label: "-dM/dT", unit: "emu/K" }], data: [[1, 3], [2, -4]] };
    const copied = payloadToTSV(payload as unknown as PlotPayload);
    expect(copied).toContain("'-dM/dT"); // what a spreadsheet gets
    await pasteDataRun(copied.replace(/\n/g, "\r\n"), useApp.setState, useApp.getState);
    expect(sent).toHaveLength(2);
    for (const text of sent) expect(text).toBe("T (K)\t-dM/dT (emu/K)\r\n1\t2\r\n3\t-4");
  });

  it("does the same for a single copied column and for a table layer's cells", async () => {
    await pasteDataRun("'+H (Oe)\n1\n2", useApp.setState, useApp.getState);
    expect(sent[0]).toBe("+H (Oe)\n1\n2");
    expect(parseTableText("'-ve\t'quoted'\n-1\tx")).toEqual([["-ve", "'quoted'"], ["-1", "x"]]);
  });
});
