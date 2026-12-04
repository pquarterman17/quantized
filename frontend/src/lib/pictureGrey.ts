// A grey matrix from a picture: the luminance of the stored pixels (ITU-R BT.601, 0.299 R + 0.587 G + 0.114 B, in floating point, the
// same weights `io/image_import.py` uses for a colour image asked for as one grey map), laid out as a matrix. Pure.
//
// Rows run BOTTOM-UP (the matrix's Y grows upward, as the grey image maps do), so the picture's top row is the matrix's last row, and the
// axes are the picture's calibration at the pixel CENTRES: X from `x[0]` at the left edge to `x[1]` at the right, Y from `y[0]` at the
// bottom edge to `y[1]` at the top. The stored copy is what is converted (a reduced picture gives a matrix of the reduced size).

import type { Grid } from "./matrixBuild";
import type { PictureBlock } from "./picture";

/** `rgba` is the canvas's `ImageData.data` of the stored copy (`width` x `height`, row 0 at the top). */
export function greyGrid(rgba: ArrayLike<number>, width: number, height: number, b: Pick<PictureBlock, "x" | "y">): Grid {
  const x = Array.from({ length: width }, (_v, i) => b.x[0] + ((i + 0.5) / width) * (b.x[1] - b.x[0]));
  const y = Array.from({ length: height }, (_v, j) => b.y[0] + ((j + 0.5) / height) * (b.y[1] - b.y[0]));
  const z: number[][] = [];
  for (let j = 0; j < height; j++) {
    const row = height - 1 - j; // bottom-up
    const line: number[] = new Array<number>(width);
    for (let i = 0; i < width; i++) {
      const k = (row * width + i) * 4;
      line[i] = 0.299 * rgba[k]! + 0.587 * rgba[k + 1]! + 0.114 * rgba[k + 2]!;
    }
    z.push(line);
  }
  return { x, y, z };
}
