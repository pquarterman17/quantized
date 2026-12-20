// S19: a file that carries a Kα2 line is refined with Kα1 only; the panel says so once.

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import PawleySection from "./PawleySection";

vi.mock("../../../lib/api/reductions", () => ({ pawleyRefine: vi.fn() }));

const scan = (metadata: Record<string, unknown>): DataStruct => ({
  time: [20, 30, 40, 50], values: [[1], [2], [3], [4]], labels: ["Intensity"], units: ["cps"],
  metadata: { x_column_name: "2-Theta", x_column_unit: "deg", ...metadata },
});

const show = (metadata: Record<string, unknown>): void => {
  useApp.setState({ datasets: [{ id: "d1", name: "p.xrdml", data: scan(metadata) }], activeId: "d1", xKey: null });
  render(<PawleySection />);
};

beforeEach(() => useApp.setState({ datasets: [], activeId: null }));

describe("Pawley: the Kα2 line", () => {
  it("says plainly that only Kα1 is used when the file has a Kα2 line", () => {
    show({ wavelength_a: 1.540598, alpha2: 1.544426 });
    expect(screen.getByText(/Only the Kα1 line \(1\.5406 Å\) is used\. This file also has a Kα2 line, which the fit does not model\./)).toBeInTheDocument();
  });

  it("says nothing when the file has no second line", () => {
    show({ wavelength_a: 1.540598 });
    expect(screen.queryByText(/Kα2/)).toBeNull();
  });
});
