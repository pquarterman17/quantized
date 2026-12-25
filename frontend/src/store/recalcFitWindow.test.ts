// An automatic refit after rows are added past the fitted X extent leaves them out, and says so.
import { describe, expect, it, vi } from "vitest";

import { recomputeStaleFits } from "./recalcFits";
import { useApp } from "./useApp";

vi.mock("../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/api")>()),
  fitModel: vi.fn(async () => ({ params: [1, 0], yFit: [0, 1], exitFlag: 1 })),
}));

describe("recalculating a saved fit", () => {
  it("says how many points its recorded X extent leaves out", async () => {
    const data = { time: [0, 1, 2], values: [[0], [1], [2]], labels: ["a"], units: [""], metadata: {} };
    const fitSpec = { model: "Linear", xKey: null, yKey: 0, range: [0, 1] as [number, number] };
    useApp.setState({ datasets: [{ id: "d", name: "d", data, fitSpec }], activeId: "d", staleFits: ["d"], recalcMode: "manual" });
    await recomputeStaleFits((p) => useApp.setState(p), useApp.getState);
    expect(useApp.getState().status).toMatch(/1 point outside the recorded fit window/);
  });
});
