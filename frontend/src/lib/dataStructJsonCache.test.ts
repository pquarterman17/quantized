// The cell-string cache keeps what the last document used, and no more: undo
// history holds every superseded `data`, so a longer life is a copy per edit.
import { describe, expect, it } from "vitest";
import { stringifyWithCells } from "./dataStructJson";
import { encodePersistedCells, type WireDataStruct } from "./nonFiniteCells";

/** A DataStruct that counts how often it is encoded (each encode reads `time` once per spread). */
function counted(seed: number) {
  const reads = { n: 0 };
  const data = {
    values: [[seed, NaN], [-0, 2]],
    labels: ["a", "b"],
    units: ["", ""],
    metadata: {},
  } as unknown as WireDataStruct;
  Object.defineProperty(data, "time", {
    enumerable: true,
    get: () => {
      reads.n++;
      return [0, 1];
    },
  });
  return { data, reads };
}

const doc = (...list: WireDataStruct[]) => stringifyWithCells((hole) => ({ d: list.map(hole) }));

describe("cell-string cache", () => {
  it("writes the replacer's own text, cached or not", () => {
    const a = counted(1);
    const b = counted(2);
    const want = JSON.stringify({ d: [a.data, b.data] }, encodePersistedCells);
    expect(doc(a.data, b.data)).toBe(want);
    expect(doc(a.data, b.data)).toBe(want);
  });

  it("reuses what the last document used and drops the rest", () => {
    const kept = counted(1);
    const replaced = counted(2);
    doc(kept.data, replaced.data);
    const first = { kept: kept.reads.n, replaced: replaced.reads.n };
    doc(kept.data);
    expect(kept.reads.n).toBe(first.kept); // cache hit
    doc(kept.data, replaced.data); // an undo brings it back: encoded again
    expect(replaced.reads.n).toBe(first.replaced * 2);
  });
});
