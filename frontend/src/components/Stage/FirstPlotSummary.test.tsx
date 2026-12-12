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
import { parseWorkspace, serializeWorkspace } from "../../lib/workspace";
import { useToasts } from "../../store/toasts";
import { useApp } from "../../store/useApp";
import Inspector from "../Inspector/Inspector";
import FirstPlotSummary from "./FirstPlotSummary";
import PlotReadouts from "./PlotReadouts";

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

beforeEach(() => {
  vi.mocked(uploadFile).mockReset();
  useToasts.setState({ toasts: [] });
  useApp.setState({ datasets: [], activeId: null, selectedIds: [], history: [], future: [], stageTab: "plot", rightCollapsed: false });
});

describe("the summary on the plot", () => {
  it("is there after the notice expired: right axis, omitted column, automatic log Y", async () => {
    await importOne();
    render(<FirstPlotSummary />);
    const group = screen.getByRole("group", { name: "How this was plotted" });
    expect(group).toHaveTextContent("Voltage on the right axis");
    expect(group).toHaveTextContent("Temperature omitted (monitor channel)");
    expect(group).toHaveTextContent("Log Y applied automatically");
    expect(group).not.toHaveTextContent("set by you");
  });

  it("is mounted by the plot's readouts chunk", async () => {
    await importOne();
    render(<PlotReadouts tool="pointer" readout={null} measurement={null} stats={null} />);
    expect(screen.getByRole("group", { name: "How this was plotted" })).toBeInTheDocument();
  });

  it("the expandable detail carries the rationale, keyboard operable", async () => {
    await importOne();
    render(<FirstPlotSummary />);
    const toggle = screen.getByRole("button", { name: /Voltage on the right axis/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(/plotting it would flatten/)).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/plotting it would flatten/)).toBeInTheDocument();
    expect(screen.getByText(/Y is positive throughout and spans/)).toBeInTheDocument();
  });

  it("is the same with the Library collapsed; the layout is CSS that wraps and clips, never overlaps", async () => {
    await importOne();
    useApp.setState({ leftCollapsed: true });
    render(<FirstPlotSummary />);
    expect(screen.getByRole("group", { name: "How this was plotted" })).toHaveTextContent("Voltage on the right axis");
    const css = readFileSync(resolve(__dirname, "../../styles/shell.css"), "utf8");
    expect(css).toMatch(/\.qzk-fpchip \{ max-width: min\(30rem, calc\(var\(--qz-frame-width, 100%\) - 16px\)\); \}/); // never wider than the frame
    expect(css).toMatch(/\.qzk-fp-text \{[^}]*text-overflow: ellipsis/); // the headline clips (full text in title and detail)
    expect(css).toMatch(/\.qzk-fp-detail \{[^}]*flex: 1 1 100%/); // the detail takes its own row, wrapping under the line
  });

  it("survives saving and reopening the project", async () => {
    await importOne();
    const json = serializeWorkspace({ ...st(), plotWindows: st().windowsForSave() });
    const back = parseWorkspace(json, { width: 5000, height: 5000 });
    const view = back.plotWindows[0].view as { yKeys: number[] | null; y2Keys: number[] | null; yScale: string };
    useApp.setState({ datasets: back.datasets, activeId: back.datasets[0].id, yKeys: view.yKeys, y2Keys: view.y2Keys, yScale: view.yScale as "log", history: [], future: [] });
    render(<FirstPlotSummary />);
    const group = screen.getByRole("group", { name: "How this was plotted" });
    expect(group).toHaveTextContent("Voltage on the right axis");
    expect(group).toHaveTextContent("Temperature omitted (monitor channel)");
    expect(group).toHaveTextContent("Log Y applied automatically");
  });

  it("a role edit drops what no longer holds and names the columns as the user's; undo restores it", async () => {
    await importOne();
    render(<FirstPlotSummary />);
    act(() => st().setY2Keys(null));
    const group = screen.getByRole("group", { name: "How this was plotted" });
    expect(group).not.toHaveTextContent("on the right axis");
    expect(group).toHaveTextContent("Columns set by you");
    act(() => st().setYKeys(null)); // Temperature is plotted now: it is no longer omitted
    expect(group).not.toHaveTextContent("omitted");
    act(() => st().setYScale("linear"));
    expect(group).not.toHaveTextContent("Log Y applied automatically");
    act(() => { st().undo(); st().undo(); st().undo(); });
    expect(screen.getByRole("group", { name: "How this was plotted" })).toHaveTextContent("Voltage on the right axis");
    expect(screen.getByRole("group", { name: "How this was plotted" })).not.toHaveTextContent("set by you");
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
    const group = screen.getByRole("group", { name: "How this was plotted" });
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
    const review = screen.getByRole("button", { name: "Review column roles" });
    review.focus();
    fireEvent.click(review);
    expect(st().rightCollapsed).toBe(false);
    await waitFor(() => expect(document.activeElement?.closest('[data-card-id="Channels"]')).not.toBeNull());
    const channels = document.querySelector('[data-card-id="Channels"]') as HTMLDetailsElement;
    expect(channels.open).toBe(true);
    expect(st().activeId).toBe(st().datasets[0].id); // selection untouched
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    expect(document.activeElement).toBe(review);
  });
});

describe("what the first plot has to say lives in text, not only in the notice", () => {
  it("the toast is gone and the words are still on screen", async () => {
    await importOne();
    expect(useToasts.getState().toasts).toHaveLength(0);
    render(<FirstPlotSummary />);
    expect(text()).toMatch(/right axis/);
  });
});
