// A browser tab's Save As never writes a file that was imported from, nor a
// name that is not a project file's: it says why and offers the picker again.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetBrowserFile } from "../lib/browserFileHandle";
import type { DataStruct } from "../lib/types";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";

const data: DataStruct = { time: [0, 1], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} };

function handle(name: string) {
  const write = vi.fn(async () => undefined);
  return {
    name,
    write,
    getFile: async () => ({ lastModified: 1, size: 1 }) as File,
    createWritable: async () => ({ write, close: async () => undefined }),
  };
}

const picker = (mock: unknown) => ((window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker = mock);

beforeEach(() => {
  resetBrowserFile();
  useToasts.setState({ toasts: [] });
  useApp.setState({
    datasets: [
      { id: "a", name: "Scan.json", data },
      { id: "b", name: "renamed", data, source: { kind: "path", path: "C:\\data\\run.json" } },
    ],
    activeId: "a",
    currentProject: null,
    status: "",
  });
});
afterEach(() => delete (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker);

describe("browser Save As", () => {
  it.each([
    ["scan.JSON", "scan.JSON is a file you imported from. Choose another name."],
    ["run.json", "run.json is a file you imported from. Choose another name."],
    ["sample.csv", "sample.csv is not a project file name (use .dwk). Choose another name."],
  ])("refuses %s, says why and asks again", async (name, why) => {
    const bad = handle(name);
    const good = handle("work.dwk");
    const said: string[] = [];
    picker(
      vi.fn()
        .mockResolvedValueOnce(bad)
        .mockImplementationOnce(async () => {
          said.push(useApp.getState().status);
          return good;
        }),
    );
    await useApp.getState().saveWorkspaceToFile();
    expect(said).toEqual([`save refused — ${why}`]);
    expect(bad.write).not.toHaveBeenCalled();
    expect(good.write).toHaveBeenCalledTimes(1);
  });

  it("leaves the refusal standing when the browser will not open a second picker", async () => {
    const bad = handle("sample.csv");
    picker(vi.fn().mockResolvedValueOnce(bad).mockRejectedValue(new DOMException("no gesture", "SecurityError")));
    useApp.getState().markProjectDirty();
    await useApp.getState().saveWorkspaceToFile();
    expect(bad.write).not.toHaveBeenCalled();
    expect(useApp.getState().status).toBe("save refused — sample.csv is not a project file name (use .dwk). Choose another name.");
    expect(useApp.getState().projectDirty).toBe(true);
  });
});
