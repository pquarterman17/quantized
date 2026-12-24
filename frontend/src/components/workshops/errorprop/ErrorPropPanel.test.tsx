import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useApp } from "../../../store/useApp";
import { emptyForm, fitQuantities, formFromDataset, toRequest } from "./errorProp";
import ErrorPropPanel from "./ErrorPropPanel";

const response = { value: 5, error: 0.11, rel_error: 0.022, ci: null, partials: [0.5, -2.5], contributions: [0.2, 0.8] };

const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  useApp.setState({ datasets: [], activeId: null });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(response), { status: 200 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ErrorPropPanel", () => {
  it("propagates the typed quantities and saves a result that reloads its own inputs", async () => {
    render(<ErrorPropPanel />);
    expect((screen.getByRole("button", { name: "Propagate" }) as HTMLButtonElement).disabled).toBe(true);
    fill("Value of V", "10");
    fill("Uncertainty of V", "0.1");
    fill("Value of I", "2");
    fireEvent.click(screen.getByRole("button", { name: "Propagate" }));
    expect((await screen.findByRole("status")).textContent).toContain("R = 5 ± 0.11 Ω");
    expect(screen.getByText("80.0 %")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add to Library" }));
    const added = useApp.getState().datasets[0]!;
    expect(added.data.values).toEqual([[5, 0.11]]);
    expect(formFromDataset(added)?.rows.map((r) => [r.name, r.value, r.error])).toEqual([["V", "10", "0.1"], ["I", "2", ""]]);
  });

  it("warns when two parameters of one fit are combined, and keeps the warning on the saved result", async () => {
    const fitSpec = { model: "Linear", params: [2, 3], errors: [0.1, 0.2] };
    useApp.setState({ datasets: [{ id: "d", name: "d", data: { time: [], values: [], labels: [], units: [], metadata: {} }, fitSpec }], activeId: "d" });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(
      url.endsWith("/models") ? { models: [{ name: "Linear", paramNames: ["m", "b"] }] } : response), { status: 200 })));
    render(<ErrorPropPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Use Linear fit" }));
    const run = async (expression: string) => {
      fill("Expression", expression);
      fireEvent.click(screen.getByRole("button", { name: "Propagate" }));
      await screen.findByRole("status");
      await vi.waitFor(() => expect(screen.queryByText(/^Out of date|the inputs changed/)).toBeNull());
    };
    await run("2 * m");
    expect(screen.queryByRole("alert")).toBeNull();
    await run("m * 5 + b");
    expect(screen.getByRole("alert").textContent).toContain("correlated");
    fireEvent.click(screen.getByRole("button", { name: "Add to Library" }));
    const added = useApp.getState().datasets.at(-1)!;
    expect((added.data.metadata["errorPropagation"] as { warning?: string }).warning).toContain("correlated");
    expect(formFromDataset(added)?.rows.map((r) => r.fit)).toEqual(["d", "d"]);
    fill("Value of b", "4"); // typed over: no longer the fit's number
    await run("m * 5 + b");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("validates rows and reads quantities from a saved fit", () => {
    const form = emptyForm();
    expect(toRequest(form)).toEqual({ problem: "V: enter a value." });
    form.rows = form.rows.map((r) => ({ ...r, value: "1", error: "-1" }));
    expect(toRequest(form)).toEqual({ problem: "V: the uncertainty must be 0 or positive." });
    const ds = { id: "d", name: "d", data: { time: [], values: [], labels: [], units: [], metadata: {} }, fitSpec: { model: "Linear", params: [2, 3], errors: [0.1, null] } };
    expect(fitQuantities(ds, ["m", "1/τ"]).map((q) => [q.name, q.value, q.error])).toEqual([["m", "2", "0.1"], ["p2", "3", ""]]);
  });

  it("gives Greek and subscripted parameters distinct usable names and keeps the originals", () => {
    const fitSpec = { model: "Bi-exponential Decay", params: [1, 2, 3, 4, 5, 6, 7], errors: [] };
    const ds = { id: "d", name: "d", data: { time: [], values: [], labels: [], units: [], metadata: {} }, fitSpec };
    const rows = fitQuantities(ds, ["A₁", "τ₁", "A₂", "τ₂", "C", "σ", "sigma"]);
    expect(rows.map((q) => q.name)).toEqual(["A1", "tau1", "A2", "tau2", "C", "sigma", "sigma_2"]);
    expect(rows.map((q) => q.from)).toEqual(["A₁", "τ₁", "A₂", "τ₂", undefined, "σ", "sigma"]);
  });
});
