import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { posteriorRequest } from "./posterior";
import PosteriorSection from "./PosteriorSection";

vi.mock("../SmallUPlot", () => ({ default: () => <div data-testid="plot" /> }));

const active: Dataset = { id: "d", name: "line.csv", data: { time: [1, 2, 3], values: [[2], [4], [6]], labels: ["y"], units: [""], metadata: {} } };
const fitData = { x: [1, 2, 3], y: [2, 4, 6], xKey: null, yKey: 0 };
const result = { params: [2, 0] };
const sample = {
  paramNames: ["m", "b"], params: [2, 0], free: [true, true], posterior_median: [2, 0], ci68Low: [1.9, -0.1], ci68High: [2.1, 0.1],
  ci95Low: [1.8, -0.2], ci95High: [2.2, 0.2], accept_rate: 0.05, noise_sigma: 0.1, samples: [[2, 0], [2.1, 0.1]],
  correlation: [[1, -0.9], [-0.9, 1]], diagnostic: { ess: [500, 400], r_hat: [1, 1.01], n_steps: 10000 },
  warnings: ["acceptance rate 0.05 is outside 0.15 to 0.5"],
};
const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200 });

beforeEach(() => {
  useApp.setState({ datasets: [active], activeId: "d" });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.endsWith("/posterior/job")) return json({ job_id: "j" });
    if (url.endsWith("/result")) return json({ result: sample });
    return json({ id: "j", status: "done", progress: 1, message: "" });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PosteriorSection", () => {
  it("samples the shown fit, shows intervals and the warning, and saves the draws", async () => {
    render(<PosteriorSection active={active} model="Linear" result={result} fitData={fitData} stale={false} />);
    fireEvent.click(screen.getByRole("button", { name: /Posterior sample/ }));
    fireEvent.click(screen.getByRole("button", { name: "Sample posterior" }));
    expect((await screen.findByRole("alert")).textContent).toContain("acceptance rate 0.05");
    expect(screen.getByText("1.8 to 2.2")).toBeTruthy();
    expect(screen.getByText(/^The noise is held fixed/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add samples to Library" }));
    const added = useApp.getState().datasets.find((d) => d.data.metadata["source"] === "posterior");
    expect(added?.data.labels).toEqual(["m", "b"]);
  });

  it("refuses a fit it cannot reproduce, and carries weights and holds", () => {
    const settings = { steps: 1000, burnIn: 100 };
    expect(posteriorRequest("Linear", { ...result, constraints: ["", "m"] }, fitData, null, settings)).toHaveProperty("problem");
    expect(posteriorRequest("Linear", result, fitData, null, { steps: 100, burnIn: 100 })).toHaveProperty("problem");
    const req = posteriorRequest("Linear", result, { ...fitData, weights: [4, 4, 4], fixed: [false, true] }, null, settings);
    expect(req).toMatchObject({ request: { dy: [0.5, 0.5, 0.5], fixed: [false, true], scale_dy: true } });
  });
});
