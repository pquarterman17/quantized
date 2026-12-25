import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { temperatureRefusal } from "./relaxation";
import RelaxationPanel from "./RelaxationPanel";

vi.mock("../SmallUPlot", () => ({ default: () => <div data-testid="plot" /> }));

const ds = (unit: string): Dataset => ({
  id: "r",
  name: "tau.csv",
  data: { time: [50, 60, 70, 80, 90], values: [[5], [4], [3], [2], [1]], labels: ["tau"], units: ["s"], metadata: { x_column_name: "T", x_column_unit: unit } },
});

const model = { tau0: 1e-9, tau0_se: 1e-10, Ea_eV: 0.05, Ea_eV_se: 0.001, R2: 0.99, AIC: -10, BIC: -9, tau_fit: [5, 4, 3, 2, 1] };
const response = { arrhenius: model, vft: { ...model, T0: 20, T0_se: 1 }, preferred: "VFT", deltaAIC: 3, deltaBIC: 2.5 };

beforeEach(() => {
  useApp.setState({ datasets: [ds("K")], activeId: "r", analysisResults: [] });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(response), { status: 200 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("RelaxationPanel", () => {
  it("fits the picked columns, shows both laws and adds the curves to the Library", async () => {
    render(<RelaxationPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Fit both laws" }));
    expect((await screen.findByRole("status")).textContent).toContain("VFT is preferred");
    expect(screen.getByText("τ₀ (s)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add to Library" }));
    const added = useApp.getState().datasets.find((d) => d.data.metadata["source"] === "relaxation");
    expect(added?.data.labels).toEqual(["τ", "τ Arrhenius", "τ VFT"]);
    expect(added?.data.metadata["relaxation"]).toMatchObject({ preferred: "VFT" });
  });

  it("refuses a temperature column in Celsius", () => {
    useApp.setState({ datasets: [ds("°C")] });
    render(<RelaxationPanel />);
    expect(screen.getByRole("button", { name: "Fit both laws" }).getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText(/need kelvin/)).toBeTruthy();
    expect(temperatureRefusal("K")).toBeNull();
    expect(temperatureRefusal("degC")).not.toBeNull();
  });
});
