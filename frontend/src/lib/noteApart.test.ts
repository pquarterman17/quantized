import { describe, expect, it } from "vitest";

import { crowds } from "./noteApart";

const box = (left: number, top = 0) => ({ left, top, width: 20, height: 14 });

describe("crowds: two columns Origin set side by side, wider here than there", () => {
  it("is the left note whose end runs into the right one by at most half a letter size", () => {
    expect(crowds(box(0), box(16), 12)).toBe(true);
    expect(crowds(box(16), box(0), 12)).toBe(false); // the right one stays
    expect(crowds(box(0), box(8), 12)).toBe(false); // a real overlap is Origin's own
    expect(crowds(box(0), box(20), 12)).toBe(false); // apart
    expect(crowds(box(0, 12), box(16), 12)).toBe(false); // hardly on the same line
  });
});
