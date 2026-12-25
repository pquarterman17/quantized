import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import PeakTrackPanel from "./PeakTrackPanel";

vi.mock("../SmallUPlot", () => ({ default: () => <div data-testid="plot" /> }));

const x = Array.from({ length: 21 }, (_, i) => 40 + i * 0.5);
const scan = (id: string, centre: number): Dataset => ({
  id,
  name: `${id}.csv`,
  data: {
    time: x, values: x.map((v) => [Math.exp(-((v - centre) ** 2))]), labels: ["I"], units: ["cps"],
    metadata: { x_column_name: "2θ", x_column_unit: "deg" },
  },
});

const response = {
  center: [45, 46], centerErr: [0.01, 0.02], height: [1, 1], fwhm: [1.6, 1.6], area: [1.7, 1.7], R2: [0.99, 0.98],
  found: [true, true], reason: ["", ""], nDatasets: 2,
};

beforeEach(() => {
  useApp.setState({ datasets: [scan("a", 45), scan("b", 46)], activeId: "a", selectedIds: [], analysisResults: [] });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(response), { status: 200 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PeakTrackPanel", () => {
  it("defaults the start position from the data, tracks, and adds the table to the Library", async () => {
    render(<PeakTrackPanel />);
    expect((screen.getByLabelText("Start position") as HTMLInputElement).value).toBe("45");
    fireEvent.click(screen.getByRole("button", { name: "Track peak" }));
    expect(await screen.findByText("Peak found in 2 of 2 scans.")).toBeTruthy();
    // The panel's default: a linear baseline, so a background is not read as peak.
    const sent = vi.mocked(fetch).mock.calls[0]![1] as RequestInit;
    expect(JSON.parse(sent.body as string)).toMatchObject({ baseline: "linear" });
    expect(screen.getByText(/^Linear baseline/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add to Library" }));
    const added = useApp.getState().datasets.find((d) => d.data.metadata["source"] === "peak-track");
    expect(added?.data.values.map((r) => r[0])).toEqual([45, 46]);
    expect(useApp.getState().analysisResults.map((r) => r.producer.id)).toContain("peak-track");
  });

  it("marks the table out of date when a setting changes, and refuses to add it", async () => {
    render(<PeakTrackPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Track peak" }));
    await screen.findByText("Peak found in 2 of 2 scans.");
    fireEvent.change(screen.getByLabelText("Start position"), { target: { value: "44" } });
    expect(screen.getByText(/Out of date/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Add to Library" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("names a scan whose width stopped at the window limit, on screen and in the table", async () => {
    // Auto half-width 0.5 on this axis: a Gaussian FWHM cannot exceed 2.355 * 0.5.
    const pinned = { ...response, fwhm: [2.355 * 0.5, 0.4] };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(pinned), { status: 200 })));
    render(<PeakTrackPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Track peak" }));
    const list = await screen.findByRole("list", { name: "scan problems" });
    expect(list.textContent).toContain("a.csv: width at the window limit");
    expect(list.textContent).not.toContain("b.csv");
    fireEvent.click(screen.getByRole("button", { name: "Add to Library" }));
    const added = useApp.getState().datasets.find((d) => d.data.metadata["source"] === "peak-track");
    expect((added?.data.metadata["peakTrack"] as { widthAtLimit: string[] }).widthAtLimit).toHaveLength(1);
  });

  it("shows the backend's refusal", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ detail: "no data points were sent" }), { status: 422 })));
    render(<PeakTrackPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Track peak" }));
    expect((await screen.findByRole("alert")).textContent).toContain("no data points");
  });
});
