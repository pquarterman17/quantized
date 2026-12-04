// A true-colour picture and a matrix from a range survive saving and reopening the project, and the project file grows by the picture's own
// bytes (once), never by a copy: the backend bounds the stored picture (io/image_picture.py), this pins that nothing here multiplies it.
import { describe, expect, it } from "vitest";

import { readMatrixSource } from "./matrixSource";
import { readPicture } from "./picture";
import type { Dataset } from "./types";
import { parseWorkspace, serializeWorkspace } from "./workspace";
import { useApp } from "../store/useApp";

const png = "iVBOR" + "A".repeat(2_000_000); // 2 MB of base64: a stand-in for a stored picture
const dataset: Dataset = {
  id: "p1", name: "shot.png",
  data: {
    time: [0, 800, 0, 800], values: [[0, 0, 0], [800, 0, 0], [0, 600, 0], [800, 600, 0]], labels: ["X", "Y", "Intensity"], units: ["px", "px", ""],
    metadata: { is2D: true, map_shape: [2, 2], map_grid: "native", picture: { v: 1, png, width: 800, height: 600, shownWidth: 800, shownHeight: 600, mode: "RGB", notes: [], x: [0, 800], y: [0, 600], scaleBar: { corner: "tl", color: "#ffffff" }, texts: [{ x: 1, y: 2, text: "n" }] } },
  },
};

describe("a picture in a saved project", () => {
  it("is written once and read back whole", () => {
    const text = serializeWorkspace({ ...useApp.getState(), datasets: [dataset] } as Parameters<typeof serializeWorkspace>[0]);
    expect(text.length).toBeLessThan(png.length * 1.05 + 20_000);
    expect(text.split(png).length - 1).toBe(1);
    const back = parseWorkspace(text).datasets[0]!;
    const b = readPicture(back.data.metadata)!;
    expect(b.png).toBe(png);
    expect(b.scaleBar?.corner).toBe("tl");
    expect(b.texts).toEqual([{ x: 1, y: 2, text: "n" }]);
    expect(b.x).toEqual([0, 800]);
  });

  it("a matrix source record survives too", () => {
    const rec = { v: 1, source: "src", sourceName: "Scan", cols: [{ i: 0, name: "10" }], rowIds: ["r1:abc123"], across: { kind: "label", field: "name" }, down: { kind: "index" }, transposed: false, hash: "0123456789abcdef" };
    const d: Dataset = { ...dataset, id: "m1", data: { ...dataset.data, metadata: { is2D: true, map_shape: [2, 2], matrix_source: rec } } };
    const text = serializeWorkspace({ ...useApp.getState(), datasets: [d] } as Parameters<typeof serializeWorkspace>[0]);
    expect(readMatrixSource(parseWorkspace(text).datasets[0]!.data.metadata)).toMatchObject({ source: "src", rowIds: ["r1:abc123"], transposed: false });
  });
});
