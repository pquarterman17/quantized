// A .dwk whose records repeat an id, or whose folders form a parent loop (hand-edited or merged outside the app). Every
// edit and delete is keyed by id, so two holders of one id are removed together; a looped folder is unreachable.
import { describe, expect, it } from "vitest";
import { parseWorkspace } from "./workspace";

const data = { time: [1, 2], values: [[1], [2]], labels: ["a"], units: [""], metadata: {} };
const doc = (extra: object, version = 4) =>
  JSON.stringify({ format: "quantized-workspace", version, datasets: [], ...extra });

describe("repeated ids and folder loops on load", () => {
  it("re-keys a repeated dataset id, keeps both datasets and says so", () => {
    const ws = parseWorkspace(doc({ datasets: [{ id: "d", name: "one", data }, { id: "d", name: "two", data }], activeId: "d" }));
    expect(ws.datasets.map((d) => d.name)).toEqual(["one", "two"]);
    expect(new Set(ws.datasets.map((d) => d.id)).size).toBe(2);
    expect(ws.datasets[0].id).toBe("d");
    expect(ws.migrationWarnings.join(" ")).toMatch(/shared an id/);
  });

  it("separates a positional fallback id from the same id written in the file", () => {
    const ws = parseWorkspace(doc({ datasets: [{ name: "no id", data }, { id: "ws-0", name: "explicit", data }] }));
    expect(new Set(ws.datasets.map((d) => d.id)).size).toBe(2);
  });

  it("re-keys a repeated folder id", () => {
    const folders = [{ id: "f", name: "A", parentId: null, order: 1 }, { id: "f", name: "B", parentId: null, order: 2 }];
    const ws = parseWorkspace(doc({ folders }));
    expect(ws.folders.map((f) => f.name)).toEqual(["A", "B"]);
    expect(new Set(ws.folders.map((f) => f.id)).size).toBe(2);
  });

  it("breaks a folder parent loop so every folder reaches the root", () => {
    const folders = [
      { id: "a", name: "A", parentId: "b", order: 1 },
      { id: "b", name: "B", parentId: "a", order: 2 },
      { id: "s", name: "Self", parentId: "s", order: 3 },
      { id: "c", name: "Child", parentId: "a", order: 4 },
    ];
    const ws = parseWorkspace(doc({ folders, datasets: [{ id: "d", name: "d", data, folderId: "c" }] }));
    const byId = new Map(ws.folders.map((f) => [f.id, f]));
    for (const start of ws.folders) {
      let cur = start;
      for (let steps = 0; cur.parentId !== null; steps++) {
        expect(steps).toBeLessThan(folders.length);
        cur = byId.get(cur.parentId)!;
      }
    }
    expect(byId.get("c")!.parentId).toBe("a"); // only the loop is cut
    expect(ws.datasets[0].folderId).toBe("c");
  });

  it("re-keys a repeated plot-window id, each window keeping its own title", () => {
    const win = (title: string) => ({ id: "w", kind: "plot", title, datasetId: null, geometry: { x: 0, y: 0, w: 100, h: 100 }, view: {} });
    const ws = parseWorkspace(doc({ plotWindows: [win("first"), win("second")] }));
    expect(ws.plotWindows.map((w) => w.title)).toEqual(["first", "second"]);
    expect(new Set(ws.plotWindows.map((w) => w.id)).size).toBe(2);
  });
});
