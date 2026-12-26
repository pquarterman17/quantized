// Audit 2026-12-26, area 4, D4 and D5: "Import with options" under forced timing. Every race is held open with a
// deferred (docs/testing.md), never left to chance, and each test waits on the hook's state.

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { importGuess, importParse, importPreview, listImportFilters } from "../../../lib/api/importFilters";
import type { DataStruct, ImportFilterWire, ImportPreviewResponse, ImportSettingsWire } from "../../../lib/types";
import "../../../store/moreActionsReady"; // loadWorkspace's body (the Open / New commands' replace)
import { useToasts } from "../../../store/toasts";
import { useApp } from "../../../store/useApp";
import { useImportWizard } from "./useImportWizard";

vi.mock("../../../lib/api/importFilters", () => ({
  importGuess: vi.fn(),
  importPreview: vi.fn(),
  importParse: vi.fn(),
  listImportFilters: vi.fn(),
  saveImportFilter: vi.fn(),
  deleteImportFilter: vi.fn(),
}));

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const BIG = "big\n1,111\n";
const SMALL = "small\n2,222\n";

const settingsFor = (text: string): ImportSettingsWire => ({
  delimiter: "auto",
  header_line: 0,
  units_line: null,
  label_line: null,
  data_start_line: 1,
  column_names: [text.split("\n")[0], "y"],
  roles: ["x", "y"],
});

const previewFor = (text: string): ImportPreviewResponse => ({
  raw_lines: text.split("\n"),
  n_lines: 2,
  delimiter: ",",
  header_line: 0,
  units_line: null,
  label_line: null,
  data_start_line: 1,
  columns: [
    { index: 0, name: text.split("\n")[0], unit: "", role: "x" },
    { index: 1, name: "y", unit: "", role: "y" },
  ],
  rows: [[1, 2]],
  n_data_rows: 1,
  n_preview_rows: 1,
  comments: [],
});

/** What the backend parses out of `text`: the number after the comma, so a dataset says whose text it came from. */
const dataFor = (text: string): DataStruct => ({
  time: [1],
  values: [[Number(text.split(",")[1])]],
  labels: ["y"],
  units: [""],
  metadata: {},
});

/** A file whose read is held until `release` is called. */
function heldFile(name: string, text: string) {
  const read = deferred<string>();
  const file = new File([text], name);
  Object.defineProperty(file, "text", { value: () => read.promise });
  return { file, release: () => read.resolve(text) };
}

const toastsSaying = (part: string) => useToasts.getState().toasts.filter((t) => t.msg.includes(part));
const other = { id: "other-1", name: "the other project's sheet", data: dataFor("x,9\n") };

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useToasts.setState({ toasts: [] });
  vi.mocked(listImportFilters).mockResolvedValue([]);
  vi.mocked(importGuess).mockImplementation((text) => Promise.resolve(settingsFor(text)));
  vi.mocked(importPreview).mockImplementation((text) => Promise.resolve(previewFor(text)));
  vi.mocked(importParse).mockImplementation((text) => Promise.resolve(dataFor(text)));
  useApp.getState().loadWorkspace({ datasets: [] });
  useApp.setState({ status: "", recent: [] });
});

describe("Import with options: each result lands on the file that asked for it (audit D4)", () => {
  it("a slow first file does not replace the second file's contents", async () => {
    const big = heldFile("big.dat", BIG);
    const { result } = renderHook(() => useImportWizard());
    let first!: Promise<void>;
    act(() => void (first = result.current.pickFile(big.file))); // held: still being read
    await act(async () => void (await result.current.pickFile(new File([SMALL], "small.dat"))));
    await waitFor(() => expect(result.current.preview?.columns[0].name).toBe("small"));
    await act(async () => { big.release(); await first; }); // the slow read lands LAST
    expect(result.current.file?.name).toBe("small.dat");
    expect(result.current.text).toBe(SMALL);
    expect(result.current.settings?.column_names?.[0]).toBe("small");
    expect(importGuess).toHaveBeenCalledTimes(1); // the superseded file is not even guessed
    await waitFor(() => expect(result.current.preview?.columns[0].name).toBe("small"));
    await act(async () => void (await result.current.doImport()));
    const [ds] = useApp.getState().datasets;
    expect(ds.name).toBe("small.dat");
    expect(ds.data.values[0][0]).toBe(222); // its own numbers, not big.dat's 111
  });

  it("a slow first guess does not put the first file's settings on the second file", async () => {
    const guess = deferred<ImportSettingsWire>();
    vi.mocked(importGuess).mockImplementationOnce(() => guess.promise);
    const { result } = renderHook(() => useImportWizard());
    let first!: Promise<void>;
    act(() => void (first = result.current.pickFile(new File([BIG], "big.dat"))));
    await waitFor(() => expect(result.current.text).toBe(BIG)); // read, its guess is held
    await act(async () => void (await result.current.pickFile(new File([SMALL], "small.dat"))));
    await waitFor(() => expect(result.current.preview?.columns[0].name).toBe("small"));
    await act(async () => { guess.resolve(settingsFor(BIG)); await first; });
    expect(result.current.settings?.column_names?.[0]).toBe("small");
    expect(result.current.text).toBe(SMALL);
    // Never one file's text previewed under the other's settings.
    for (const [text, settings] of vi.mocked(importPreview).mock.calls) expect(settings.column_names?.[0]).toBe(text.split("\n")[0]);
  });

  it("a slow first read that FAILS says nothing about the second file", async () => {
    const read = deferred<string>();
    const bad = new File([BIG], "big.dat");
    Object.defineProperty(bad, "text", { value: () => read.promise });
    const { result } = renderHook(() => useImportWizard());
    let first!: Promise<void>;
    act(() => void (first = result.current.pickFile(bad)));
    await act(async () => void (await result.current.pickFile(new File([SMALL], "small.dat"))));
    await waitFor(() => expect(result.current.preview?.columns[0].name).toBe("small"));
    await act(async () => { read.reject(new Error("disk gone")); await first; });
    expect(result.current.error).toBeNull();
    expect(result.current.preview?.columns[0].name).toBe("small");
  });

  it("a filter answer for the first file is not applied to the second", async () => {
    const filt: ImportFilterWire = { name: "f", glob: "*.dat", settings: { ...settingsFor(BIG), delimiter: "tab" }, updated: "t" };
    vi.mocked(listImportFilters).mockResolvedValue([filt]);
    const { result } = renderHook(() => useImportWizard());
    await waitFor(() => expect(result.current.filters).toHaveLength(1));
    await act(async () => void (await result.current.pickFile(new File([BIG], "big.dat"))));
    await waitFor(() => expect(result.current.preview?.columns[0].name).toBe("big"));
    const held = deferred<ImportPreviewResponse>();
    vi.mocked(importPreview).mockImplementationOnce(() => held.promise);
    let applying!: Promise<void>;
    act(() => void (applying = result.current.applyFilter("f")));
    await waitFor(() => expect(result.current.filterApplying).toBe(true));
    await act(async () => void (await result.current.pickFile(new File([SMALL], "small.dat"))));
    await waitFor(() => expect(result.current.preview?.columns[0].name).toBe("small"));
    await act(async () => { held.resolve(previewFor(BIG)); await applying; });
    expect(result.current.settings?.delimiter).toBe("auto"); // small.dat keeps its own guess
    expect(result.current.preview?.columns[0].name).toBe("small");
    expect(result.current.filterApplying).toBe(false);
  });

  it("with one file and no second pick, nothing changes: it is read, guessed, previewed and imported", async () => {
    const { result } = renderHook(() => useImportWizard());
    await act(async () => void (await result.current.pickFile(new File([BIG], "big.dat"))));
    await waitFor(() => expect(result.current.preview?.columns[0].name).toBe("big"));
    expect(result.current.busy).toBe(false);
    await act(async () => void (await result.current.doImport()));
    expect(useApp.getState().datasets.map((d) => [d.name, d.data.values[0][0]])).toEqual([["big.dat", 111]]);
    expect(result.current.imported).toBe(true);
    expect(toastsSaying("imported big.dat")).toHaveLength(1);
  });
});

describe("Import with options: the import stays in the project it was asked for (audit D5)", () => {
  async function ready() {
    const hook = renderHook(() => useImportWizard());
    await act(async () => void (await hook.result.current.pickFile(new File([BIG], "big.dat"))));
    await waitFor(() => expect(hook.result.current.preview?.columns[0].name).toBe("big"));
    return hook;
  }

  it("another project opened while the file is parsed: nothing lands there, and the user is told once", async () => {
    const parse = deferred<DataStruct>();
    vi.mocked(importParse).mockImplementationOnce(() => parse.promise);
    const { result } = await ready();
    let importing!: Promise<void>;
    act(() => void (importing = result.current.doImport()));
    await waitFor(() => expect(result.current.importing).toBe(true));
    act(() => useApp.getState().loadWorkspace({ datasets: [other] })); // File ▸ Open's replace
    const opened = useApp.getState();
    await act(async () => { parse.resolve(dataFor(BIG)); await expect(importing).resolves.toBeUndefined(); });
    const now = useApp.getState();
    expect(now.datasets).toBe(opened.datasets); // not one write into the other project
    expect(now.history).toBe(opened.history);
    expect(now.activeId).toBe(opened.activeId);
    expect(now.recent).toBe(opened.recent);
    expect(toastsSaying("was not imported")).toHaveLength(1);
    expect(toastsSaying("was not imported")[0].msg).toContain("big.dat");
    expect(toastsSaying("imported big.dat")).toHaveLength(0);
    expect(result.current.importing).toBe(false);
    expect(result.current.imported).toBe(false);
  });

  it("the same project all along: the file is imported as before, with no such notice", async () => {
    const parse = deferred<DataStruct>();
    vi.mocked(importParse).mockImplementationOnce(() => parse.promise);
    const { result } = await ready();
    let importing!: Promise<void>;
    act(() => void (importing = result.current.doImport()));
    await waitFor(() => expect(result.current.importing).toBe(true));
    await act(async () => { parse.resolve(dataFor(BIG)); await importing; });
    expect(useApp.getState().datasets.map((d) => d.name)).toEqual(["big.dat"]);
    expect(toastsSaying("was not imported")).toHaveLength(0);
    expect(toastsSaying("imported big.dat")).toHaveLength(1);
    expect(result.current.imported).toBe(true);
  });
});
