// Where an exported figure goes: the desktop bridge, or the browser's download.

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ write: vi.fn(), pick: vi.fn(), desktop: true, save: vi.fn(), noted: vi.fn() }));
vi.mock("./desktopBridge", async (actual) => ({
  ...(await actual<typeof import("./desktopBridge")>()),
  api: () => (mocks.desktop ? { write_figure: mocks.write, pick_figure_file: mocks.pick } : null),
}));
vi.mock("./download", async (actual) => ({ ...(await actual<typeof import("./download")>()), saveBlob: mocks.save, noteSaved: mocks.noted }));

import { useApp } from "../store/useApp";
import { figureSaver } from "./figureDelivery";

const data = { time: [1], values: [[1]], labels: ["I"], units: [""], metadata: {} };
const blob = new Blob(["%PDF-"]);
const about = () => mocks.write.mock.calls.at(-1)![1] as Record<string, unknown>;

beforeEach(() => {
  mocks.desktop = true;
  for (const m of [mocks.write, mocks.pick, mocks.save, mocks.noted]) m.mockReset();
  mocks.write.mockResolvedValue({ ok: true, path: "/proj/a_b.pdf" });
  useApp.setState({
    datasets: [{ id: "a", name: "a.csv", data, source: { kind: "path", path: "/data/a.csv" } }],
    activeId: "a", focusedWindowId: null, plotTitle: "a/b", currentProject: null,
  } as never);
});

describe("in a browser tab", () => {
  it("Quick export downloads under the graph's title; the window keeps the server's name", async () => {
    mocks.desktop = false;
    await figureSaver(useApp.getState, true)!(blob, "a.pdf");
    expect(mocks.save).toHaveBeenCalledWith(blob, "a_b.pdf");
    expect(figureSaver(useApp.getState, false)).toBeUndefined();
  });

  it("a graph with no title keeps the server's name", async () => {
    mocks.desktop = false;
    useApp.setState({ plotTitle: " " });
    await figureSaver(useApp.getState, true)!(blob, "a.svg");
    expect(mocks.save).toHaveBeenCalledWith(blob, "a.svg");
  });
});

describe("on the desktop", () => {
  it("Quick export writes with no dialog and says where", async () => {
    await figureSaver(useApp.getState, true)!(blob, "a.pdf");
    expect(about()).toMatchObject({ fmt: "pdf", name: "a_b", project_path: "", source_path: "/data/a.csv", picked: false });
    expect(mocks.pick).not.toHaveBeenCalled();
    expect(mocks.noted).toHaveBeenCalledWith("Saved /proj/a_b.pdf");
  });

  it("an unsaved project's graphs are told apart from the next project's", async () => {
    useApp.setState({ docEpoch: 3 });
    await figureSaver(useApp.getState, true)!(blob, "a.pdf");
    const first = about().graph;
    useApp.setState({ docEpoch: 4 });
    await figureSaver(useApp.getState, true)!(blob, "a.pdf");
    expect(about().graph).not.toBe(first);
    useApp.setState({ currentProject: { path: "/proj/p.dwk" } } as never);
    await figureSaver(useApp.getState, true)!(blob, "a.pdf");
    const saved = about();
    useApp.setState({ docEpoch: 9 });
    await figureSaver(useApp.getState, true)!(blob, "a.pdf");
    expect(about().graph).toBe(saved.graph);
    expect(saved.project_path).toBe("/proj/p.dwk");
  });

  it("with no folder it asks with the Save dialog, then writes the answer", async () => {
    mocks.write.mockResolvedValueOnce({ ok: false, needs_dialog: true });
    mocks.pick.mockResolvedValue({ path: "/x/a_b.pdf" });
    await figureSaver(useApp.getState, true)!(blob, "a.pdf");
    expect(about().picked).toBe(true);
    expect(mocks.noted).toHaveBeenCalledTimes(1);
  });

  it("the export window always asks with the Save dialog first", async () => {
    mocks.pick.mockResolvedValue({ path: "/x/a.pdf" });
    await figureSaver(useApp.getState, false)!(blob, "a.pdf");
    expect(mocks.write).toHaveBeenCalledTimes(1);
    expect(about()).toMatchObject({ name: "a", picked: true });
  });

  it("a cancelled dialog is an abort, and nothing is written or announced", async () => {
    mocks.pick.mockResolvedValue({ path: null });
    await expect(figureSaver(useApp.getState, false)!(blob, "a.pdf")).rejects.toMatchObject({ name: "AbortError" });
    expect(mocks.write).not.toHaveBeenCalled();
    expect(mocks.noted).not.toHaveBeenCalled();
  });

  it("a failed write throws the bridge's cause and announces nothing", async () => {
    mocks.write.mockResolvedValue({ ok: false, error: "[Errno 28]", cause: "disk full" });
    await expect(figureSaver(useApp.getState, true)!(blob, "a.pdf")).rejects.toThrow("disk full");
    expect(mocks.noted).not.toHaveBeenCalled();
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
