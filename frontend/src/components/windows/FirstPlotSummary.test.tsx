// "How this was plotted": the first plot's decisions stay findable after the import toast expires and after a
// project is saved and reopened; a line is shown only while its decision is in force (a role edit drops it and the
// summary says the columns are the user's; undo restores it); "Review column roles" reaches the existing editors by
// keyboard and Escape returns focus. Driven through the real import action. Baseline on main (before this change):
// after the toast, the plot and the Inspector said nothing of a right axis, an omitted column or an automatic log Y.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { uploadFile } from "../../lib/api";
import { firstPlotSummary } from "../../lib/firstPlotSummary";
import type { DataStruct } from "../../lib/types";
import { defaultPlotView, type PlotWindow } from "../../lib/plotview";
import { parseWorkspace, serializeWorkspace } from "../../lib/workspace";
import { useToasts } from "../../store/toasts";
import { useApp } from "../../store/useApp";
import Inspector from "../Inspector/Inspector";
import FirstPlotSummary from "./FirstPlotSummary";
import LayoutWindowFrame from "../workshops/windowlayout/LayoutWindowFrame";
import PlotWindowFrame from "./PlotWindowFrame";

vi.mock("../workshops/windowlayout/LayoutWindowContent", () => ({ default: () => null })); // the docked body is not under test (and pulls in uPlot)
vi.mock("../../lib/api", async (orig) => ({ ...(await orig<typeof import("../../lib/api")>()), uploadFile: vi.fn() }));

const N = 60;
const q = Array.from({ length: N }, (_, i) => 0.01 + (0.29 * i) / (N - 1));
// R spans > 3 decades (auto log Y); Temperature is a monitor against a Q X; Voltage is a second unit (right axis).
const xrr: DataStruct = {
  time: q,
  values: q.map((x, i) => [Math.min(1, 2e-8 / x ** 4), 300 + 0.05 * Math.sin(i), 1 + 0.1 * Math.cos(i)]),
  labels: ["R", "Temperature", "Voltage"],
  units: ["", "K", "V"],
  metadata: { x_column_name: "Qz", x_column_unit: "1/A", technique: "generic" },
};
const st = () => useApp.getState();

async function importOne() {
  vi.mocked(uploadFile).mockResolvedValue(xrr);
  await act(async () => { await st().importFiles([new File(["x"], "xrr.dat")]); });
  act(() => useToasts.setState({ toasts: [] })); // the notice has expired
}
const text = () => document.body.textContent ?? "";
const NAME = "How this was plotted";
/** Open the popover from its title-bar button; returns the popover. */
function openIt() {
  const b = screen.getByRole("button", { name: NAME });
  if (b.getAttribute("aria-expanded") !== "true") fireEvent.click(b);
  return screen.getByRole("region", { name: NAME });
}

beforeEach(() => {
  vi.mocked(uploadFile).mockReset();
  useToasts.setState({ toasts: [] });
  useApp.setState({ datasets: [], activeId: null, selectedIds: [], history: [], future: [], stageTab: "plot", rightCollapsed: false });
});

describe("the summary on the graph", () => {
  it("is there after the notice expired: right axis, omitted column, automatic log Y", async () => {
    await importOne();
    render(<FirstPlotSummary />);
    const group = openIt();
    expect(group).toHaveTextContent("Voltage on the right axis");
    expect(group).toHaveTextContent("Temperature omitted (monitor channel)");
    expect(group).toHaveTextContent("Log Y applied automatically");
    expect(group).not.toHaveTextContent("set by you");
  });

  it("is a title-bar button of the focused graph window only, closed by default (no text on the figure)", async () => {
    await importOne();
    const win = { id: "w1", kind: "plot", title: "", datasetId: st().datasets[0].id, geometry: { x: 0, y: 0, w: 480, h: 360 }, z: 0, winState: "normal", view: defaultPlotView(), bg: "theme", linkGroup: null, pinned: false } as PlotWindow;
    const meta = { channels: 3, rows: 60 };
    const { rerender } = render(<PlotWindowFrame win={win} focused datasetName="xrr.dat" datasetMeta={meta}><div /></PlotWindowFrame>);
    const bar = document.querySelector(".qzk-plotwin-titlebar") as HTMLElement;
    const btn = screen.getByRole("button", { name: NAME });
    expect(bar.contains(btn)).toBe(true);
    expect(btn).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("region", { name: NAME })).toBeNull(); // nothing but the button until opened
    expect(bar.textContent).not.toMatch(/right axis|omitted|Log Y/);
    rerender(<PlotWindowFrame win={win} focused={false} datasetName="xrr.dat" datasetMeta={meta}><div /></PlotWindowFrame>);
    expect(screen.queryByRole("button", { name: NAME })).toBeNull(); // the store's view is the focused window's
  });

  it("is also in a docked layout window's title bar, beside the dock buttons and never over the graph", async () => {
    await importOne();
    const w = st().plotWindows[0];
    useApp.setState({ focusedWindowId: w.id });
    render(<LayoutWindowFrame refId={`plot:${w.id}`} slot="centre" title="xrr.dat" />);
    const bar = document.querySelector(".qzk-wl-title") as HTMLElement;
    expect(bar.contains(screen.getByRole("button", { name: NAME }))).toBe(true);
    expect(bar.textContent).not.toMatch(/right axis|omitted|Log Y/);
  });

  it("opens one row per decision with its rationale; Escape and an outside click close it", async () => {
    await importOne();
    render(<FirstPlotSummary />);
    const btn = screen.getByRole("button", { name: NAME });
    expect(screen.queryByText(/so it was treated as a monitor/)).toBeNull();
    const pop = openIt();
    expect(btn).toHaveAttribute("aria-expanded", "true");
    expect(pop.querySelectorAll("li")).toHaveLength(3);
    expect(screen.getByText(/Temperature varies by only <0\.1 % \(299\.9\d*–300\.0\d* K\), so it was treated as a monitor, not plotted\./)).toBeInTheDocument();
    expect(screen.getByText(/Y is positive throughout and spans/)).toBeInTheDocument();
    expect(pop.parentElement).toBe(document.body); // portalled: the title bar's clipping never cuts it
    fireEvent.keyDown(pop, { key: "Escape" });
    expect(screen.queryByRole("region", { name: NAME })).toBeNull();
    expect(document.activeElement).toBe(btn);
    openIt();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("region", { name: NAME })).toBeNull();
  });

  it("is the same with the Library collapsed; the popover wraps within the viewport and never clips", async () => {
    await importOne();
    useApp.setState({ leftCollapsed: true });
    render(<FirstPlotSummary />);
    expect(openIt()).toHaveTextContent("Voltage on the right axis");
    const css = readFileSync(resolve(__dirname, "../../styles/shell.css"), "utf8");
    expect(css).toMatch(/\.qzk-fp-pop \{[^}]*width: min\(26rem, calc\(100vw - 16px\)\)/); // never wider than the window
    expect(css).toMatch(/\.qzk-fp-pop \{[^}]*max-height: calc\(100vh - 16px\); overflow-y: auto/);
    expect(css).toMatch(/\.qzk-fp-list li \{[^}]*overflow-wrap: anywhere/); // each decision on its own row, wrapping
    expect(css).not.toMatch(/qzk-fp-text|qzk-fpchip/); // no ellipsized sentence on the figure
  });

  it("survives saving and reopening the project", async () => {
    await importOne();
    const json = serializeWorkspace({ ...st(), plotWindows: st().windowsForSave() });
    const back = parseWorkspace(json, { width: 5000, height: 5000 });
    const view = back.plotWindows[0].view as { yKeys: number[] | null; y2Keys: number[] | null; yScale: string };
    useApp.setState({ datasets: back.datasets, activeId: back.datasets[0].id, yKeys: view.yKeys, y2Keys: view.y2Keys, yScale: view.yScale as "log", history: [], future: [] });
    render(<FirstPlotSummary />);
    const group = openIt();
    expect(group).toHaveTextContent("Voltage on the right axis");
    expect(group).toHaveTextContent("Temperature omitted (monitor channel)");
    expect(group).toHaveTextContent("Log Y applied automatically");
  });

  it("a role edit drops what no longer holds and names the columns as the user's; undo restores it", async () => {
    await importOne();
    render(<FirstPlotSummary />);
    act(() => st().setY2Keys(null));
    const group = openIt();
    expect(group).not.toHaveTextContent("on the right axis");
    expect(group).toHaveTextContent("Columns set by you");
    act(() => st().setYKeys(null)); // Temperature is plotted now: it is no longer omitted
    expect(group).not.toHaveTextContent("omitted");
    act(() => st().setYScale("linear"));
    expect(group).not.toHaveTextContent("Log Y applied automatically");
    act(() => { st().undo(); st().undo(); st().undo(); });
    expect(openIt()).toHaveTextContent("Voltage on the right axis");
    expect(openIt()).not.toHaveTextContent("set by you");
  });

  it("a wide file's series cap is counted, shown while the selection is the cap's, and dropped after an edit", async () => {
    const cols = Array.from({ length: 30 }, (_, c) => ({ c }));
    const wide: DataStruct = {
      time: q,
      values: q.map((_, i) => cols.map(({ c }) => (c + 1) * Math.sin(i / 7 + c))),
      labels: cols.map(({ c }) => `C${c}`),
      units: cols.map(() => "V"),
      metadata: { x_column_name: "Field", x_column_unit: "Oe", technique: "generic" },
    };
    vi.mocked(uploadFile).mockResolvedValue(wide);
    await act(async () => { await st().importFiles([new File(["x"], "wide.dat")]); });
    render(<FirstPlotSummary />);
    const group = openIt();
    expect(group).toHaveTextContent("18 more omitted (series limit)");
    act(() => st().setYKeys([0, 1]));
    expect(group).not.toHaveTextContent("series limit");
  });

  it("says nothing for a dataset whose first plot decided nothing, or whose columns changed since", async () => {
    await importOne();
    const ds = st().datasets[0];
    const view = { xKey: null, yKeys: null, y2Keys: null, yScale: "linear", hiddenChannels: [] };
    expect(firstPlotSummary({ ...ds, data: { ...ds.data, labels: ["R", "T", "V2"] } }, view)).toBeNull();
    expect(firstPlotSummary({ ...ds, data: { ...ds.data, metadata: {} } }, view)).toBeNull();
  });
});

describe("Review column roles", () => {
  it("opens the Channels editor, focuses it, and Escape returns focus to the button", async () => {
    await importOne();
    useApp.setState({ rightCollapsed: true });
    render(<><FirstPlotSummary /><Inspector /></>);
    const opener = screen.getByRole("button", { name: NAME });
    opener.focus();
    openIt();
    fireEvent.click(screen.getByRole("button", { name: "Review column roles" }));
    expect(st().rightCollapsed).toBe(false);
    await waitFor(() => expect(document.activeElement?.closest('[data-card-id="Channels"]')).not.toBeNull());
    const channels = document.querySelector('[data-card-id="Channels"]') as HTMLDetailsElement;
    expect(channels.open).toBe(true);
    // A programmatic move shows the focus ring (not only keyboard-initiated focus), and the ring is cleared on blur.
    expect(document.activeElement?.hasAttribute("data-focus-ring")).toBe(true);
    const ringed = document.activeElement as HTMLElement;
    ringed.blur();
    expect(ringed.hasAttribute("data-focus-ring")).toBe(false);
    ringed.focus();
    expect(st().activeId).toBe(st().datasets[0].id); // selection untouched
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    expect(document.activeElement).toBe(opener);
  });
});

describe("what the first plot has to say lives in text, not only in the notice", () => {
  it("the toast is gone and the words are still on screen", async () => {
    await importOne();
    expect(useToasts.getState().toasts).toHaveLength(0);
    render(<FirstPlotSummary />);
    openIt();
    expect(text()).toMatch(/right axis/);
  });
});

describe("a near-constant channel says what happened, and the icon is neutral", () => {
  it("states the real spread and range (Temperature 300-302 K), not a bare 'monitor channel'", async () => {
    vi.mocked(uploadFile).mockResolvedValue({
      ...xrr,
      values: q.map((x, i) => [Math.min(1, 2e-8 / x ** 4), 300 + (2 * i) / (N - 1), 1 + 0.1 * Math.cos(i)]),
    });
    await act(async () => { await st().importFiles([new File(["x"], "xrr.dat")]); });
    render(<FirstPlotSummary />);
    expect(openIt()).toHaveTextContent("Temperature varies by only 0.7 % (300–302 K), so it was treated as a monitor, not plotted.");
  });

  it("a temperature that moves a lot is described as read alongside X, with its range", () => {
    const hot: DataStruct = { ...xrr, values: q.map((_x, i) => [1, 10 + 290 * (i / (N - 1)), 1]) };
    return import("../../lib/firstPlotMonitorWhy").then(({ monitorWhy }) => {
      expect(monitorWhy(hot, 1, null)).toBe("Temperature is read alongside Qz, not the measured quantity (10–300 K), so it was treated as a monitor, not plotted.");
      expect(monitorWhy({ ...hot, values: q.map(() => [1, 5, 1]) }, 1, null)).toBe("Temperature never changes (5 K), so it was treated as a monitor, not plotted.");
    });
  });

  it("the title-bar button takes the neutral text colour, never the title bar's accent tint", () => {
    const css = readFileSync(resolve(__dirname, "../../styles/shell.css"), "utf8");
    const rule = /\.qzk-fp-btn \{[^}]*\}/.exec(css)![0];
    expect(rule).toMatch(/color: var\(--text-dim\)/);
    expect(rule).not.toMatch(/color: inherit|--danger|--accent/);
  });
});
