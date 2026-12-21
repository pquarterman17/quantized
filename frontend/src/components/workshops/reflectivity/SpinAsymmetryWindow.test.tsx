// Spin asymmetry in its own window: SA = (R++ - R--)/(R++ + R--) from two measured spin channels on one
// Q grid, added to the library with its uncertainty. (Ported from the old reflectivity window's "Spin asym."
// mode: the view and its rules are unchanged, only the window around them.)

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { spinAsymmetry } from "../../../lib/api/reductions";
import { useApp } from "../../../store/useApp";
import SpinAsymmetryWindow from "./SpinAsymmetryWindow";

vi.mock("../../../lib/api/reductions", () => ({ spinAsymmetry: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  useApp.setState({ datasets: [], activeId: null, status: "", spinAsymmetryOpen: true });
});

describe("SpinAsymmetryWindow", () => {
  const channel = (id: string, r: number[]) => ({
    id, name: `${id}.dat`,
    data: {
      time: [0.01, 0.02, 0.03], values: r.map((v) => [v, 0.01]), labels: ["R", "dR"], units: ["", ""],
      metadata: { x_column_name: "Q", x_column_unit: "1/Å" },
    },
  });

  it("pairs R++ with R-- on one Q grid and adds SA(Q) with dSA to the library", async () => {
    useApp.setState({ datasets: [channel("up", [0.9, 0.5, 0.1]), channel("down", [0.7, 0.5, 0.3])], activeId: "up" });
    vi.mocked(spinAsymmetry).mockResolvedValue({ asymmetry: [0.125, 0, -0.5], d_asymmetry: [0.01, 0.01, 0.02], n_valid: 3 });
    render(<SpinAsymmetryWindow />);

    expect(await screen.findByLabelText("R++ dataset")).toHaveValue("up");
    expect(screen.getByLabelText("R−− dataset")).toHaveValue("down");
    expect(screen.getByLabelText("R++ error")).toHaveValue("1"); // dR bound to R
    expect(screen.getByText("Spin asymmetry", { selector: "[id]" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Spin asymmetry → Library" }));
    await screen.findByText(/3 of 3 Q points valid/);
    expect(spinAsymmetry).toHaveBeenCalledWith({
      r_pp: [0.9, 0.5, 0.1], r_mm: [0.7, 0.5, 0.3], dr_pp: [0.01, 0.01, 0.01], dr_mm: [0.01, 0.01, 0.01],
    });
    const sa = useApp.getState().datasets[2];
    expect(sa.data.labels).toEqual(["SA", "dSA"]);
    expect(sa.data.values[2]).toEqual([-0.5, 0.02]);
    expect(sa.errorRoles).toEqual([{ channel: 1, target: 0, axis: "y", side: "both" }]);
  });

  it("refuses two channels on different Q grids", async () => {
    const other = channel("down", [1, 1, 1]);
    other.data.time = [0.01, 0.025, 0.03];
    useApp.setState({ datasets: [channel("up", [1, 1, 1]), other], activeId: "up" });
    render(<SpinAsymmetryWindow />);
    fireEvent.click(await screen.findByRole("button", { name: "Spin asymmetry → Library" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("different Q grids");
    expect(spinAsymmetry).not.toHaveBeenCalled();
  });
});
