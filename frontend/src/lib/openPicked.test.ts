import { describe, expect, it, vi } from "vitest";

import type { StoreGet } from "./exportActive";
import { openPicked } from "./openPicked";
import { isDataFile } from "./openWorkspaceCommand";

const file = (name: string) => new File(["x"], name);

function run(names: string[]) {
  const importFiles = vi.fn<(files: File[]) => void>();
  const setStatus = vi.fn();
  const open = vi.fn<(file: File, then?: () => void) => void>();
  const state = { importFiles, setStatus, docEpoch: 1 };
  openPicked((() => state) as unknown as StoreGet, names.map(file), open);
  return { importFiles, setStatus, open, state };
}

describe("Open… with data files", () => {
  it("imports data files", () => {
    const r = run(["a.csv", "b.dat"]);
    expect(r.importFiles.mock.calls[0][0].map((f) => f.name)).toEqual(["a.csv", "b.dat"]);
    expect(r.open).not.toHaveBeenCalled();
  });

  it("opens the project when one is among them, and says the rest were not imported", () => {
    const r = run(["a.csv", "p.dwk"]);
    expect(r.open.mock.calls[0][0].name).toBe("p.dwk");
    expect(r.importFiles).not.toHaveBeenCalled();
    r.state.docEpoch = 2; // the project replaced this one
    r.open.mock.calls[0]![1]!();
    expect(r.setStatus).toHaveBeenCalledWith("Opening p.dwk only: import the other files afterwards", "warn");
  });

  it("says nothing about the rest when nothing was opened", () => {
    const r = run(["a.csv", "p.dwk"]);
    r.open.mock.calls[0]![1]!(); // handed back with the project unchanged
    expect(r.setStatus).not.toHaveBeenCalled();
  });

  it("does nothing for a cancelled picker", () => {
    expect(run([]).importFiles).not.toHaveBeenCalled();
  });
});

describe("Open… decides by the extension", () => {
  it("imports only known data extensions; a name that says nothing opens as a project", () => {
    expect(["a.csv", "A.DAT", "x.datA", "y.opj"].map(isDataFile)).toEqual([true, true, true, true]);
    expect(["p.dwk", "p.json", "3f2a-9c", "notes.unknown", undefined].map(isDataFile)).toEqual([false, false, false, false, false]);
  });
});
