import { describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api/magneticTransition";
import { transitionBatchItem } from "./transitionBatchItems";
import type { Dataset } from "../../../lib/types";

describe("transitionBatchItem", () => {
  it("carries the notes of a row with a number into the table's warnings", async () => {
    vi.spyOn(api, "magneticTransitionTemperature").mockResolvedValue({
      branches: [{ label: "warming", results: [{ ok: true, t: 9.3, err: 0.1, width: 0.9, label: "Two tangents", notes: ["The window set by hand is wide."] }] }],
      notes: [],
    } as unknown as Awaited<ReturnType<typeof api.magneticTransitionTemperature>>);
    const time = Array.from({ length: 20 }, (_, k) => 2 + k);
    const dataset = {
      id: "a", name: "a",
      data: { time, values: time.map((t) => [t * 2]), labels: ["M"], units: ["emu"], metadata: { x_column_name: "Temperature", x_column_unit: "K" } },
    } as unknown as Dataset;
    const out = await transitionBatchItem(dataset, "M", "two_tangent", 2);
    expect(out.warnings).toEqual(["warming: The window set by hand is wide."]);
  });
});
