// Trash view (MAIN_PLAN #32; widened by P3.7). The behaviour worth pinning
// is the ASYMMETRY: restoring is one click, deleting one row permanently is
// two, and emptying the WHOLE trash shows a purge preview first — trash
// exists to make deletion recoverable, so the recovering action should be
// frictionless and the irreversible ones should not.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Profiler } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import TrashPanel from "./TrashPanel";
import { askConfirm } from "../../overlays/ConfirmDialog";
import { byteSize, createTrashSlice, type DatasetTrashEntry } from "../../../store/trash";
import { visibleTrash } from "../../../lib/trashVisible";
import { useApp } from "../../../store/useApp";
import type { Dataset } from "../../../lib/types";

vi.mock("../../overlays/ConfirmDialog", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../overlays/ConfirmDialog")>();
  return { ...actual, askConfirm: vi.fn() };
});

const ds = (id: string): Dataset => ({
  id,
  name: `${id}.dat`,
  data: { time: [0], values: [[1]], labels: ["M"], units: [""], metadata: {} },
});

const dsEntry = (id: string, at = Date.now()): DatasetTrashEntry => ({
  kind: "dataset", at, bytes: byteSize(ds(id)), dataset: ds(id),
});

beforeEach(() => {
  vi.clearAllMocks();
  useApp.setState({ datasets: [], trash: [], trashOpen: true, activeId: null, status: "" });
});

describe("TrashPanel", () => {
  it("explains itself when empty, rather than showing a bare box", () => {
    render(<TrashPanel />);
    expect(screen.getByText(/The Trash is empty/)).toBeInTheDocument();
  });

  it("lists trashed datasets with a kind badge and size", () => {
    useApp.setState({ trash: [dsEntry("a")] });
    render(<TrashPanel />);
    expect(screen.getByText("a.dat")).toBeInTheDocument();
    expect(screen.getByText("Data")).toBeInTheDocument();
  });

  it("restores in ONE click", async () => {
    useApp.setState({ trash: [dsEntry("a")] });
    render(<TrashPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    // Every kind's restore resolves through one dynamic import (store/
    // trashRestore.ts) — wait on the STATE it lands, not on a call.
    await waitFor(() => expect(useApp.getState().datasets.map((d) => d.id)).toEqual(["a"]));
    expect(useApp.getState().trash).toHaveLength(0);
  });

  it("asks before deleting one row permanently, and keeps it on Cancel", async () => {
    vi.mocked(askConfirm).mockResolvedValue(false);
    useApp.setState({ trash: [dsEntry("a")] });
    render(<TrashPanel />);
    fireEvent.click(screen.getByRole("button", { name: /^Delete permanently: / }));
    const [title, message, , danger] = vi.mocked(askConfirm).mock.calls[0];
    expect(title).toBe('Delete "a.dat" permanently?');
    expect(message).toMatch(/cannot be undone/);
    expect(danger).toBe(true); // destructive style, and the body does not focus the action
    await Promise.resolve();
    expect(useApp.getState().trash).toHaveLength(1);
  });

  it("deletes one row permanently on confirm", async () => {
    vi.mocked(askConfirm).mockResolvedValue(true);
    useApp.setState({ trash: [dsEntry("a")] });
    render(<TrashPanel />);
    fireEvent.click(screen.getByRole("button", { name: /^Delete permanently: / }));
    await waitFor(() => expect(useApp.getState().trash).toHaveLength(0));
    expect(useApp.getState().datasets).toHaveLength(0); // purge ≠ restore
  });

  it("STATES how long the Trash lasts and what it keeps", () => {
    useApp.setState({ trash: [dsEntry("a")] });
    render(<TrashPanel />);
    expect(screen.getByText(/Emptied when you close the project/)).toBeInTheDocument();
    expect(screen.getByText(/MiB at most/)).toBeInTheDocument();
    expect(screen.getByText(/Source files are never touched/)).toBeInTheDocument();
  });

  it("shows a summary line naming counts/kinds and total size", () => {
    useApp.setState({ trash: [dsEntry("a"), dsEntry("b")] });
    render(<TrashPanel />);
    expect(screen.getByText(/2 datasets/)).toBeInTheDocument();
  });

  it("a restore whose lazy chunk fails to load reports it instead of doing nothing (self-review on #292)", async () => {
    useApp.setState({ trash: [dsEntry("a")], restoreFromTrash: async () => { throw new Error("chunk load failed"); } });
    render(<TrashPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    await waitFor(() => expect(useApp.getState().status).toMatch(/could not restore a\.dat/));
    expect(useApp.getState().trash).toHaveLength(1); // nothing was consumed
  });

  it("Empty Trash keeps a delete that lands while the confirm is open", async () => {
    useApp.setState({ trash: [dsEntry("a")] });
    vi.mocked(askConfirm).mockImplementation(async () => {
      useApp.getState().sendEntriesToTrash([dsEntry("late")]); // a Delete keypress during the dialog
      return true;
    });
    render(<TrashPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Empty Trash…" }));
    await waitFor(() => expect(useApp.getState().status).toBe("emptied Trash (1 item)"));
    expect(useApp.getState().trash.map((e) => (e.kind === "dataset" ? e.dataset.id : ""))).toEqual(["late"]);
  });

  it("Empty trash asks first, with a purge-preview body naming what's lost", async () => {
    vi.mocked(askConfirm).mockResolvedValue(false);
    useApp.setState({ trash: [dsEntry("a"), dsEntry("b")] });
    render(<TrashPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Empty Trash…" }));
    // askConfirm is called synchronously, before emptyTrash's first await —
    // a bare (unwrapped) assertion is fine (see architecture.test.ts's own
    // weak-wait-ratchet doc); no need to synchronize on it.
    expect(askConfirm).toHaveBeenCalled();
    const [title, message] = vi.mocked(askConfirm).mock.calls[0];
    expect(title).toMatch(/Empty Trash/);
    expect(message).toMatch(/2 datasets/);
    expect(message).toMatch(/cannot be undone/);
    await Promise.resolve(); // flush the resolved (cancelled) confirm
    expect(useApp.getState().trash).toHaveLength(2); // cancelled — nothing purged
  });

  it("Empty trash purges everything only on confirm", async () => {
    vi.mocked(askConfirm).mockResolvedValue(true);
    useApp.setState({ trash: [dsEntry("a"), dsEntry("b")] });
    render(<TrashPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Empty Trash…" }));
    await waitFor(() => expect(useApp.getState().trash).toHaveLength(0));
  });
});

describe("TrashPanel restore is an undo step", () => {
  it("Restore, then Undo through the real panel button: the entry comes back with the object gone, and Redo puts the object back", async () => {
    // An earlier test replaced the action with a throwing stub: put the real one back.
    const { restoreFromTrash } = createTrashSlice(useApp.setState, useApp.getState);
    useApp.setState({ restoreFromTrash, trash: [dsEntry("a")], history: [], future: [] });
    render(<TrashPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    await waitFor(() => expect(useApp.getState().datasets.map((d) => d.id)).toEqual(["a"]));
    expect(useApp.getState().history.at(-1)?.label).toBe("restore from Trash");
    act(() => useApp.getState().undo());
    expect(useApp.getState().datasets).toHaveLength(0);
    expect(useApp.getState().trash).toHaveLength(1);
    expect(screen.getByText("a.dat")).toBeInTheDocument(); // the panel lists it again
    act(() => useApp.getState().redo());
    expect(useApp.getState().datasets.map((d) => d.id)).toEqual(["a"]);
  });
});

describe("TrashPanel right-click menus (GUI_REDESIGN_PLAN 3.3)", () => {
  it("a row offers Restore and Delete permanently…, the background Empty Trash…", async () => {
    useApp.setState({ trash: [dsEntry("a")] });
    render(<TrashPanel />);
    fireEvent.contextMenu(screen.getByText("a.dat"));
    expect(screen.getAllByRole("menuitem").map((e) => e.querySelector(".qzk-ctx-label")?.textContent).filter((l) => !l?.startsWith("Help"))).toEqual(["Restore", "Delete permanently…"]);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.contextMenu(screen.getByText(/Emptied when you close/));
    expect(screen.getByRole("menuitem", { name: "Empty Trash…" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Restore" })).toBeNull();
  });
});

describe("TrashPanel cost", () => {
  it("does not re-render for a store change the list does not depend on", () => {
    useApp.setState({ trash: [dsEntry("a")] });
    const commits = vi.fn();
    render(<Profiler id="trash" onRender={commits}><TrashPanel /></Profiler>);
    const mounted = commits.mock.calls.length;
    act(() => useApp.setState({ status: "something else" }));
    expect(commits.mock.calls.length).toBe(mounted);
  });

  it("an empty Trash costs no walk of the library", () => {
    const state = { ...useApp.getState(), trash: [] };
    Object.defineProperty(state, "datasets", { get: () => { throw new Error("walked"); } });
    expect(visibleTrash(state)).toEqual([]);
  });
});
