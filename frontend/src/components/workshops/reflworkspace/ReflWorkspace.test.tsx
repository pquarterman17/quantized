// The workspace shell through the real store: starter model, the data it binds,
// the preview before any fit, a fit through the stubbed server, the fitted
// values applied to the model.

import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import mock from "../../../../../tests/fixtures/refl_ws_mock_fit.json";
import { TEST_PRESETS, xrrDataset } from "../reflectivity/reflFit.testkit";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useReflWsLayout } from "../../../store/reflWsLayout";
import { useApp } from "../../../store/useApp";
import { useReflWsLive } from "./useReflWsLive";
import { useReflWsSettings } from "./useReflWsSettings";
import ReflWorkspace from "./ReflWorkspace";

vi.mock("uplot", async () => ({ default: (await import("../reflectivity/reflFit.testkit")).UPlotStub }));

const fake = (body: unknown): Response => ({ ok: true, status: 200, statusText: "OK", headers: new Headers(), json: () => Promise.resolve(body) }) as unknown as Response;
let bodies: { url: string; body?: unknown }[] = [];

beforeEach(() => {
  bodies = [];
  useReflWsLive.getState().clear();
  vi.stubGlobal(
    "fetch",
    vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
      const u = String(url);
      bodies.push({ url: u, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (u.endsWith("/presets")) return Promise.resolve(fake({ presets: TEST_PRESETS }));
      if (u.endsWith("/simulate")) return Promise.resolve(fake({ q: [0.01, 0.06], r: [1, 0.01] }));
      if (u.endsWith("/sld-profile")) return Promise.resolve(fake({ z: [0, 1], sld: [0, 1e-5] }));
      if (u.endsWith("/fit/job")) return Promise.resolve(fake({ job_id: "j1" }));
      if (u.endsWith("/result")) return Promise.resolve(fake({ result: mock }));
      return Promise.resolve(fake({ id: "j1", status: "done", progress: 1, message: "" }));
    }),
  );
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  useReflWsSettings.getState().reset();
  useReflWsLayout.setState({ tab: "sample", folded: false, width: 540 });
  useApp.setState({ datasets: [xrrDataset()], activeId: "xrr", pages: [], editableFigures: [] });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ReflWorkspace", () => {
  it("opens on a starter model with the active data set bound, and plots the data before any fit", async () => {
    render(<ReflWorkspace onClose={() => undefined} />);
    await screen.findByLabelText("Layers");
    expect(useReflWorkspace.getState().model?.layers.map((l) => l.name)).toEqual(["Air / Vacuum", "Nickel", "Silicon"]);
    await waitFor(() => expect(useReflWorkspace.getState().model?.data).toHaveLength(1));
    expect(await screen.findByTestId("ws-r-plot")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Run fit" })).toBeEnabled();
  });

  it("runs the fit with the compiled model, and the fit overwrites the values at once", async () => {
    const user = userEvent.setup();
    render(<ReflWorkspace onClose={() => undefined} />);
    await waitFor(() => expect(useReflWorkspace.getState().model?.data).toHaveLength(1));
    const before = useReflWorkspace.getState().model;
    await user.click(screen.getByRole("button", { name: "Run fit" }));
    const chip = await screen.findByTestId("ws-status-chip");
    await waitFor(() => expect(chip.getAttribute("data-state")).not.toBe("idle"));
    const sent = bodies.find((b) => b.url.endsWith("/fit/job"))?.body as { parameters: { name: string }[]; channels: unknown[] };
    expect(sent.parameters.map((p) => p.name)).toContain("L1.thickness");
    expect(sent.channels).toHaveLength(1);
    // No "Apply" step: the table holds the fitted values as soon as the fit is in, and Undo takes them back.
    await waitFor(() => expect(useReflWorkspace.getState().model).not.toBe(before));
    expect(useReflWorkspace.getState().model?.layers[1].thickness.value).not.toBe(before?.layers[1].thickness.value);
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(useReflWorkspace.getState().model?.layers[1].thickness.value).toBe(before?.layers[1].thickness.value);
    expect(useReflWsLive.getState().result).toBeNull();
    expect(screen.queryByTestId("ws-objective")).toBeNull();
  });

  it("turns a second stack on and off without losing it, and shows the share and the second stack's layers", async () => {
    const user = userEvent.setup();
    render(<ReflWorkspace onClose={() => undefined} />);
    await waitFor(() => expect(useReflWorkspace.getState().model?.data).toHaveLength(1));
    const box = screen.getByRole("checkbox", { name: /Second domain/ });
    await user.selectOptions(screen.getByLabelText("Second stack starts as"), "bare");
    await user.click(box);
    expect(await screen.findByLabelText("Second stack layers")).toBeTruthy();
    // the second stack takes flat layers only: no graded toggle in its table
    expect(within(screen.getByLabelText("Second stack layers")).queryByRole("button", { name: /Make graded/ })).toBeNull();
    expect(screen.getAllByRole("button", { name: /Make graded/ }).length).toBeGreaterThan(0); // the first stack has them
    const frac = screen.getByLabelText("Share of the beam on the second stack") as HTMLInputElement;
    await user.clear(frac);
    await user.type(frac, "0.35{Enter}");
    expect(useReflWorkspace.getState().model?.mixture?.fraction.value).toBe(0.35);
    await user.click(screen.getByRole("button", { name: "Share of the beam on the second stack fitted" }));
    expect(useReflWorkspace.getState().model?.mixture?.fraction.vary).toBe(false);
    await user.click(box);
    expect(useReflWorkspace.getState().model?.mixture).toBeUndefined();
    expect(screen.getByText(/Second stack kept for later/)).toBeTruthy();
    await user.click(box);
    expect(useReflWorkspace.getState().model?.mixture?.fraction).toMatchObject({ value: 0.35, vary: false });
  });

  it("offers dR weighting only while every data set has a dR column, and says so", async () => {
    const user = userEvent.setup();
    render(<ReflWorkspace onClose={() => undefined} />);
    await waitFor(() => expect(useReflWorkspace.getState().model?.data).toHaveLength(1));
    const weighting = screen.getByLabelText("weighting") as HTMLSelectElement;
    expect((weighting.querySelector('option[value="dr"]') as HTMLOptionElement).disabled).toBe(false);
    await user.click(screen.getByRole("tab", { name: "Data" }));
    await user.click(screen.getByRole("button", { name: "More ▾" }));
    await user.selectOptions(screen.getByLabelText(/ error column$/), "__none__");
    expect((weighting.querySelector('option[value="dr"]') as HTMLOptionElement).disabled).toBe(true);
    expect(weighting.value).toBe("log");
    expect(weighting.querySelector('option[value="dr"]')!.textContent).toMatch(/needs an error column/);
  });

  it("blocks the run and says why when the model cannot be sent", async () => {
    render(<ReflWorkspace onClose={() => undefined} />);
    await waitFor(() => expect(useReflWorkspace.getState().model?.data).toHaveLength(1));
    act(() => useReflWorkspace.getState().setConstraint({ id: "c", target: "L1.thickness", expr: "L9.thickness + 1" }));
    const list = await screen.findByLabelText("why the fit cannot run");
    expect(within(list).getAllByRole("listitem").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Run fit" })).toBeDisabled();
  });
});
