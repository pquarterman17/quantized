import { describe, expect, it } from "vitest";

import { gridDataStruct, readGrid } from "./matrixBuild";
import { greyGrid } from "./pictureGrey";

// a 3 wide, 2 tall picture, RGBA, row 0 at the TOP: red green blue / white black grey
const px = [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255, 0, 0, 0, 255, 100, 100, 100, 255];

describe("greyGrid", () => {
  it("is the luminance of the stored pixels, bottom row first, so the top row is the last matrix row", () => {
    const g = greyGrid(px, 3, 2, { x: [0, 3], y: [0, 2] });
    expect(g.z[0]).toEqual([255, 0, 100]); // the picture's BOTTOM row: white, black, grey
    expect(g.z[1]![0]).toBeCloseTo(0.299 * 255, 9); // the TOP row: red
    expect(g.z[1]![1]).toBeCloseTo(0.587 * 255, 9);
    expect(g.z[1]![2]).toBeCloseTo(0.114 * 255, 9);
  });
  it("calibrates the axes at the pixel centres from the edge limits, reversed limits included", () => {
    const g = greyGrid(px, 3, 2, { x: [0, 30], y: [0, 4] });
    expect(g.x).toEqual([5, 15, 25]);
    expect(g.y).toEqual([1, 3]);
    const r = greyGrid(px, 3, 2, { x: [30, 0], y: [4, 0] });
    expect(r.x).toEqual([25, 15, 5]);
    expect(r.y).toEqual([3, 1]);
  });
  it("makes a dataset the Map tab and the worksheet read back exactly", () => {
    const g = greyGrid(px, 3, 2, { x: [0, 3], y: [0, 2] });
    const back = readGrid(gridDataStruct(g, { x: "X", y: "Y", z: "L" }))!;
    expect(back.z).toEqual(g.z);
  });
});
