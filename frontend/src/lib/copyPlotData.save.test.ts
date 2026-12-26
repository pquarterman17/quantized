// "Export data…" ▸ the graph's curves: the file written.

import { describe, expect, it, vi } from "vitest";

import { savePlotData } from "./copyPlotData";
import { saveBlob } from "./download";
import type { PlotPayload } from "./plotdata";

vi.mock("./download", () => ({ saveBlob: vi.fn() }));

const payload = { data: [[1, 2], [3, null]], series: [{ label: "I, raw", unit: "cps" }], xLabel: "2θ", xUnit: "deg" } as unknown as PlotPayload;

describe("savePlotData", () => {
  it.each([
    ["csv", '2θ (deg),"I, raw (cps)"\n1,3\n2,\n'],
    ["tsv", "2θ (deg)\tI, raw (cps)\n1\t3\n2\t\n"],
  ] as const)("writes the plotted columns as %s", async (fmt, expected) => {
    vi.mocked(saveBlob).mockClear();
    await savePlotData(payload, () => payload, `scan_curves.${fmt}`, fmt);
    const [blob, name] = vi.mocked(saveBlob).mock.calls[0];
    expect(name).toBe(`scan_curves.${fmt}`);
    expect(await blob.text()).toBe(expected);
  });
});
