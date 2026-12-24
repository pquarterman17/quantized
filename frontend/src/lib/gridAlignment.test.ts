import { describe, expect, it } from "vitest";

import { alignedShape } from "./gridAlignment";

const f = (v: number[]) => Float64Array.from(v);

describe("alignedShape", () => {
  it("keeps a rectilinear mesh", () => {
    expect(alignedShape(f([1, 2, 3, 1, 2, 3]), f([7, 7, 7, 8, 8, 8]), [2, 3])).toEqual([2, 3]);
  });

  it("rejects a snapshot map, whose 2theta window moves between frames", () => {
    expect(alignedShape(f([1, 2, 3, 2, 3, 4]), f([7, 7, 7, 8, 8, 8]), [2, 3])).toBeNull();
  });

  it("rejects a coupled map, whose omega sweeps within a frame", () => {
    expect(alignedShape(f([1, 2, 3, 1, 2, 3]), f([7, 7.5, 8, 8, 8.5, 9]), [2, 3])).toBeNull();
  });
});
