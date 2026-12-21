// "Add to report" in the Williamson-Hall window, through the real panel and store: after a fit the button adds
// ONE report holding the numbers, the peaks, the settings, the window's own cautions and the figure; before a
// fit there is nothing to send, and an edit that clears the result switches it off again.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { williamsonHall } from "../../../lib/api/reductions";
import { useApp } from "../../../store/useApp";
import ReductionsPanel from "./ReductionsPanel";

vi.mock("../../../lib/api/reductions", () => ({ williamsonHall: vi.fn() }));
vi.mock("../../../lib/reportFigurePreview", () => ({ attachSpecPreview: async () => true }));

const scan = { time: [10, 20, 30], values: [[1], [2], [3]], labels: ["Intensity"], units: ["cps"], metadata: { wavelength_a: 1.5406 } };

beforeEach(() => {
  vi.mocked(williamsonHall).mockResolvedValue({
    grain_size_nm: 42.5, microstrain: 0.001, r2: 0.62, plot_x: [1, 2, 3], plot_y: [0.002, 0.003, 0.0035], fit_line: [0.0007, 0.0013],
  });
  useApp.setState({
    datasets: [{ id: "d1", name: "film.xrdml", data: scan }] as never, activeId: "d1", reports: [],
    reductionsOpen: true, reductionsMethod: "williamson-hall",
  });
  render(<ReductionsPanel />);
});

const type = (label: string, v: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: v } });

describe("Williamson-Hall: Add to report", () => {
  it("has nothing to send before a fit, and sends what the window shows after one", async () => {
    expect(screen.queryByRole("button", { name: "Add to report" })).not.toBeInTheDocument();
    [[28.4, 0.12], [47.3, 0.15], [56.1, 0.17]].forEach(([t, f], i) => {
      if (i >= 2) fireEvent.click(screen.getByRole("button", { name: "+ Add peak" }));
      type(`peak ${i + 1} 2θ`, String(t));
      type(`peak ${i + 1} FWHM`, String(f));
    });
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await screen.findByText("Grain size");
    fireEvent.click(screen.getByRole("button", { name: "Add to report" }));
    await waitFor(() => expect(useApp.getState().reports).toHaveLength(1));
    const sheet = useApp.getState().reports[0]!.report;
    const result = sheet.sections.find((s) => s.title === "Result")!;
    const params = result.blocks.find((b) => b.type === "params");
    expect(params && params.type === "params" && params.params.map((p) => [p.name, p.value, p.unit ?? ""])).toEqual([
      ["Grain size", 42.5, "nm"], ["Microstrain", 0.001, ""], ["R²", 0.62, ""],
    ]);
    const text = JSON.stringify(sheet);
    expect(text).toContain("R² is below 0.8; inspect phase mixing and peak choices.");
    expect(text).toContain("No instrument broadening is removed, so the size is a lower limit.");
    expect(text).toContain("Wavelength (Å): 1.5406");
    expect(sheet.sections.some((s) => s.title === "Figure" && s.blocks[0]?.type === "figure")).toBe(true);
    expect(sheet.source_refs).toEqual([{ kind: "dataset", id: "d1", name: "film.xrdml" }]);
  });

  it("is gone once an edit clears the result", async () => {
    [[28.4, 0.12], [47.3, 0.15]].forEach(([t, f], i) => { type(`peak ${i + 1} 2θ`, String(t)); type(`peak ${i + 1} FWHM`, String(f)); });
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await screen.findByText("Grain size");
    expect(screen.getByRole("button", { name: "Add to report" })).toBeInTheDocument();
    type("peak 1 FWHM", "0.13");
    expect(screen.queryByRole("button", { name: "Add to report" })).not.toBeInTheDocument();
  });
});
