// The new shell through the real stores: the two tabs, the divider and the fold (and that they are remembered), the header's
// Undo and Reset, and the Data tab (data sets, their switches, names, Q ranges, "More").

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import mock from "../../../../../tests/fixtures/refl_ws_mock_fit.json";
import { TEST_PRESETS, xrrDataset } from "../reflectivity/reflFit.testkit";
import type { Dataset } from "../../../lib/types";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { LEFT_MIN, LEFT_STEP, storedLayout, useReflWsLayout } from "../../../store/reflWsLayout";
import { useApp } from "../../../store/useApp";
import { resetUndoForTests } from "./reflWsUndo";
import { useReflWsLive } from "./useReflWsLive";
import { useReflWsSettings } from "./useReflWsSettings";
import ReflWorkspace from "./ReflWorkspace";

vi.mock("uplot", async () => ({ default: (await import("../reflectivity/reflFit.testkit")).UPlotStub }));

const fake = (body: unknown): Response => ({ ok: true, status: 200, statusText: "OK", headers: new Headers(), json: () => Promise.resolve(body) }) as unknown as Response;
let calls: { url: string; body?: { channels?: unknown[]; parameters?: { name: string }[] } }[] = [];

const Q = [0.01, 0.02, 0.03, 0.04, 0.05, 0.06];
const FOUR = {
  id: "four",
  name: "film.refl",
  data: {
    time: Q,
    values: Q.map(() => [1e-4, 0.5, 1e-3, 0.4, 1e-3, 0.3, 1e-3, 0.2, 1e-3, 0.1, 1e-3, 0.09, 1e-3, 0.05, 1e-3, 0.04, 1e-3]),
    labels: ["dQ", "R1++", "dR1++", "R1--", "dR1--", "R2++", "dR2++", "R2--", "dR2--", "R3++", "dR3++", "R3--", "dR3--", "R4++", "dR4++", "R4--", "dR4--"],
    units: Array(17).fill(""),
    metadata: {},
  },
} as unknown as Dataset;

const model = () => useReflWorkspace.getState().model!;
const sets = () => screen.getAllByTestId("ws-data-set");

beforeEach(() => {
  calls = [];
  localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
      const u = String(url);
      calls.push({ url: u, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (u.endsWith("/presets")) return Promise.resolve(fake({ presets: TEST_PRESETS }));
      if (u.endsWith("/fit/job")) return Promise.resolve(fake({ job_id: "j1" }));
      if (u.endsWith("/result")) return Promise.resolve(fake({ result: mock }));
      if (u.endsWith("/dream/estimate")) return Promise.resolve(fake({ n_free: 3, n_chains: 12, n_generations: 100, n_evaluations: 1200, eval_units: 1000, seconds: 130, deadline_s: 300, reaches_deadline: false }));
      return Promise.resolve(fake({ id: "j1", status: "done", progress: 1, message: "" }));
    }),
  );
  useReflWsLive.getState().clear();
  useReflWsSettings.getState().reset();
  useReflWsLayout.setState({ tab: "data", folded: false, width: 540 });
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  useApp.setState({ datasets: [FOUR, xrrDataset("xrr")], activeId: "four", pages: [], editableFigures: [] });
  resetUndoForTests();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function open() {
  const view = render(<ReflWorkspace onClose={() => undefined} />);
  await waitFor(() => expect(useReflWorkspace.getState().model?.data).toHaveLength(8));
  return view;
}

describe("the two tabs", () => {
  it("open on Data, keep the Sample tab's content mounted but hidden, and remember the choice", async () => {
    const user = userEvent.setup();
    await open();
    expect(screen.getByRole("tab", { name: "Data" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("ws-data-tab")).toBeVisible();
    expect(screen.getByLabelText("Layers")).not.toBeVisible(); // mounted, so nothing of it is lost, but not shown
    await user.click(screen.getByRole("tab", { name: "Sample" }));
    expect(screen.getByLabelText("Layers")).toBeVisible();
    expect(storedLayout().tab).toBe("sample");
  });
});

describe("the divider", () => {
  it("moves with the arrow keys (Shift: 1 px), folds with Enter and comes back, and remembers it all", async () => {
    const user = userEvent.setup();
    await open();
    const grip = screen.getByRole("separator", { name: /width of the data and sample side/i });
    expect(grip).toHaveAttribute("aria-valuenow", "540");
    // jsdom has no layout: the left side reports the stored width, as a real one that fits would.
    const left = screen.getByLabelText("data and sample");
    left.getBoundingClientRect = () => ({ width: useReflWsLayout.getState().width, height: 600, x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, toJSON: () => ({}) });
    grip.focus();
    await user.keyboard("{ArrowRight}");
    expect(useReflWsLayout.getState().width).toBe(540 + LEFT_STEP);
    await user.keyboard("{Shift>}{ArrowRight}{/Shift}");
    expect(useReflWsLayout.getState().width).toBe(540 + LEFT_STEP + 1);
    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(useReflWsLayout.getState().width).toBe(540 - LEFT_STEP + 1);
    useReflWsLayout.getState().setWidth(LEFT_MIN);
    await user.keyboard("{ArrowLeft}");
    expect(useReflWsLayout.getState().width).toBe(LEFT_MIN); // never under its floor
    await user.keyboard("{Enter}");
    expect(useReflWsLayout.getState().folded).toBe(true);
    expect(screen.queryByRole("tab", { name: "Data" })).toBeNull(); // folded away completely
    expect(screen.getByRole("button", { name: /show the data and sample side/i })).toBeVisible();
    await user.click(screen.getByRole("button", { name: /show the data and sample side/i }));
    expect(screen.getByRole("tab", { name: "Data" })).toBeVisible();
    expect(storedLayout()).toMatchObject({ folded: false, width: LEFT_MIN });
    await user.click(screen.getByRole("button", { name: /fold the data and sample side away/i }));
    expect(storedLayout().folded).toBe(true);
  });

  it("drags with the pointer and writes the width once, on release", async () => {
    await open();
    const grip = screen.getByRole("separator", { name: /width of the data and sample side/i });
    const left = screen.getByLabelText("data and sample");
    left.getBoundingClientRect = () => ({ width: 500, height: 600, x: 0, y: 0, top: 0, left: 0, right: 500, bottom: 600, toJSON: () => ({}) });
    fireEvent.pointerDown(grip, { button: 0, clientX: 500, pointerId: 1 });
    fireEvent.pointerMove(grip, { clientX: 560, pointerId: 1 });
    expect(useReflWsLayout.getState().width).toBe(540); // live on the grid only
    fireEvent.pointerUp(grip, { clientX: 620, pointerId: 1 });
    expect(useReflWsLayout.getState().width).toBe(620);
  });
});

describe("the Data tab", () => {
  it("shows one data set per field, named by the file's columns, each with its cross sections", async () => {
    const user = userEvent.setup();
    await open();
    expect(sets().map((s) => within(s).getByRole("button", { name: /^R\d$/ }).textContent)).toEqual(["R1", "R2", "R3", "R4"]);
    // the first is open: its two cross sections, the scale, More
    const first = sets()[0];
    expect(within(first).getAllByTestId("ws-cross-section")).toHaveLength(2);
    expect(within(first).getByLabelText("R1 ++ Q min")).toBeVisible();
    // four data sets fit the tab, so every card is open at once
    expect(within(sets()[2]).getAllByTestId("ws-cross-section")).toHaveLength(2);
    await user.click(within(sets()[2]).getByRole("button", { name: "Close R3" }));
    expect(within(sets()[2]).queryAllByTestId("ws-cross-section")).toHaveLength(0);
  });

  it("a data set off, or one of its cross sections, leaves the request and the graphs, and comes back whole", async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole("switch", { name: "R2 on" }));
    expect(model().data.filter((d) => d.off).map((d) => d.sample)).toEqual(["S2", "S2"]);
    expect(within(sets()[1]).getByRole("switch", { name: "R2 on" })).toHaveAttribute("aria-checked", "false");
    // the run sends six curves
    await user.click(screen.getByRole("button", { name: "Run fit" }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/fit/job"))).toBe(true));
    const sent = calls.find((c) => c.url.endsWith("/fit/job"))?.body;
    expect(sent?.channels).toHaveLength(6);
    expect(sent?.parameters?.some((p) => p.name.startsWith("S2."))).toBe(false);
    // one cross section of a data set: the data set shows "1 of 2 on"
    await user.click(screen.getByRole("switch", { name: "R2 on" }));
    expect(model().data.some((d) => d.off)).toBe(false);
    await user.click(screen.getByRole("switch", { name: "R1 −− on" }));
    expect(within(sets()[0]).getByText("1 of 2 on")).toBeVisible();
    expect(model().data).toHaveLength(8);
  });

  it("renames in place and the new name reaches the model", async () => {
    const user = userEvent.setup();
    await open();
    await user.click(within(sets()[0]).getByRole("button", { name: "Rename R1" }));
    const box = screen.getByLabelText("Name of R1");
    await user.clear(box);
    await user.type(box, "1 T{Enter}");
    expect(model().samples[0].label).toBe("1 T");
    expect(within(sets()[0]).getByRole("button", { name: "1 T" })).toBeVisible();
  });

  it("a cross section takes its own Q range, with the shared window as its placeholder", async () => {
    const user = userEvent.setup();
    await open();
    act(() => useReflWsSettings.getState().patch({ qMin: 0.015 }));
    const lo = screen.getByLabelText("R1 ++ Q min") as HTMLInputElement;
    expect(lo.placeholder).toBe("0.015");
    await user.type(lo, "0.02{Enter}");
    expect(model().data[0].channel.qMin).toBe(0.02);
    expect(model().data[1].channel.qMin).toBeUndefined();
  });

  it("scale: a new data set's is its own; the menu makes it one value for all, and typing then edits that", async () => {
    const user = userEvent.setup();
    await open();
    const scale = within(sets()[1]).getByLabelText("R2 scale") as HTMLInputElement;
    await user.clear(scale);
    await user.type(scale, "0.9{Enter}");
    expect(model().samples[1].scale?.value).toBe(0.9); // its own: separate is where a new data set starts
    expect(model().globals.scale.value).toBe(1);
    await user.click(within(sets()[1]).getByRole("checkbox", { name: "Fit R2 scale" }));
    await user.selectOptions(within(sets()[1]).getByLabelText("Sharing of R2 scale"), "shared");
    expect(model().samples[1].scale).toBeUndefined();
    const again = within(sets()[1]).getByLabelText("R2 scale") as HTMLInputElement;
    await user.clear(again);
    await user.type(again, "1.2{Enter}");
    expect(model().globals.scale.value).toBe(1.2);
  });

  it("More holds the background, the columns in plain words and 'a different film'", async () => {
    const user = userEvent.setup();
    await open();
    await user.click(within(sets()[1]).getByRole("button", { name: "More ▾" }));
    expect(within(sets()[1]).getByLabelText("R2 background")).toBeVisible();
    expect(within(sets()[1]).getByLabelText("R2 ++ reflectivity column")).toBeVisible();
    expect(within(sets()[1]).getByLabelText("R2 ++ error column")).toBeVisible();
    expect(within(sets()[1]).getByLabelText("R2 ++ resolution column")).toBeVisible();
    await user.click(within(sets()[1]).getByRole("checkbox", { name: "R2 is a different film" }));
    expect(model().layers[1].perSample.S2?.thickness).toBeDefined();
    await user.click(within(sets()[1]).getByRole("checkbox", { name: "R2 is a different film" }));
    expect(model().layers[1].perSample.S2?.thickness).toBeUndefined();
  });

  it("never says S1 or S2 to the user", async () => {
    await open();
    const text = screen.getByTestId("ws-data-tab").textContent ?? "";
    expect(text).not.toMatch(/\bS[1-8]\b/);
  });
});

describe("Undo and Reset in the header", () => {
  it("are off until there is something to go back to; an edit is undone from the button and from Ctrl+Z", async () => {
    const user = userEvent.setup();
    await open();
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Reset to start values" })).toBeDisabled();
    await user.click(screen.getByRole("switch", { name: "R3 on" }));
    expect(model().data.some((d) => d.off)).toBe(true);
    expect(screen.getByRole("button", { name: "Undo" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(model().data.some((d) => d.off)).toBe(false);
    await new Promise((r) => setTimeout(r, 5));
    await user.click(screen.getByRole("switch", { name: "R3 on" }));
    await new Promise((r) => setTimeout(r, 5));
    fireEvent.keyDown(screen.getByRole("switch", { name: "R3 on" }), { key: "z", ctrlKey: true });
    expect(model().data.some((d) => d.off)).toBe(false);
  });

  it("claims the undo and redo keys pressed on its controls, so they never reach the plot behind", async () => {
    await open();
    const control = screen.getByRole("switch", { name: "R3 on" });
    for (const key of [{ key: "z" }, { key: "Z", shiftKey: true }, { key: "y" }]) expect(fireEvent.keyDown(control, { ...key, ctrlKey: true })).toBe(false);
    expect(fireEvent.keyDown(control, { key: "s", ctrlKey: true })).toBe(true);
    // A click on its bare surface puts the focus in it, so the keys stay there too.
    expect(control.closest("section.qzk-wsw")).toHaveAttribute("tabindex", "-1");
  });

  it("binding the data is not a step: Undo does not take the data away", async () => {
    await open();
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
  });
});

describe("a fit that overwrote the values", () => {
  it("is still current when the project is left and opened again, and an edit then makes it out of date", async () => {
    const user = userEvent.setup();
    const view = await open();
    await user.click(screen.getByRole("button", { name: "Run fit" }));
    await waitFor(() => expect(screen.getByTestId("ws-status-chip").getAttribute("data-state")).toMatch(/good|poor|converged/));
    const state = screen.getByTestId("ws-status-chip").getAttribute("data-state");
    expect(state).not.toBe("stale");
    view.unmount();
    render(<ReflWorkspace onClose={() => undefined} />);
    await waitFor(() => expect(screen.getByTestId("ws-status-chip").getAttribute("data-state")).toBe(state));
    await user.click(screen.getByRole("switch", { name: "R3 on" }));
    await waitFor(() => expect(screen.getByTestId("ws-status-chip").getAttribute("data-state")).toBe("stale"));
  });
});

describe("the fit options", () => {
  it("open in flow under the header, and the uncertainty run says how long it takes", async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole("button", { name: "Fit options" }));
    expect(screen.getByTestId("ws-run-options")).toBeVisible();
    await user.click(screen.getByRole("checkbox", { name: /Estimate uncertainty after the fit/ }));
    await waitFor(() => expect(screen.getByTestId("ws-dream-estimate")).toHaveTextContent("About 2 min 10 s"));
    expect(screen.getByTestId("ws-dream-estimate")).toHaveAttribute("data-reaches-deadline", "false");
    const asked = calls.find((c) => c.url.endsWith("/dream/estimate"));
    expect(asked?.body?.channels).toHaveLength(8);
  });
});
