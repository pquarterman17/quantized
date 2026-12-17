import { describe, expect, it } from "vitest";

import { IDB_VALUE_LIMIT_BYTES } from "./autosaveSizeHint";
import { OVERLAY_WARN_MIN_GROWTH, OVERLAY_WARN_ROWS, overlayRowTotal, overlayWarnMessage, overlayWarnRows } from "./overlayRowWarning";
import type { Dataset, LinkedCurve } from "./types";

const sheet = (id: string, rows: number, cols = 2): Dataset => ({
  id,
  name: id,
  data: { time: new Array<number>(rows).fill(0), values: [], labels: Array.from({ length: cols }, (_, i) => `c${i}`), units: [], metadata: {} },
});
const curve = (datasetId: string, yKey = 0, xKey: number | null = null): LinkedCurve => ({ datasetId, xKey, yKey, label: "" });

describe("overlayRowTotal", () => {
  it("counts one block per distinct (source, X): two Y columns of one sheet share its rows", () => {
    const ds = [sheet("a", 1000), sheet("b", 500)];
    expect(overlayRowTotal([curve("a", 0), curve("a", 1), curve("b")], ds)).toBe(1500);
    expect(overlayRowTotal([curve("a", 0), curve("a", 1, 0)], ds)).toBe(2000); // a second X is a second block
  });

  it("gives a curve whose source or column is gone no rows", () => {
    expect(overlayRowTotal([curve("gone"), curve("a", 9), curve("a", 0, 7)], [sheet("a", 1000)])).toBe(0);
  });
});

describe("overlayWarnRows", () => {
  const ds = [sheet("a", 200_000), sheet("b", 200_000), sheet("s", 20), sheet("big", 1_000_000)];

  it("stays quiet at or below the threshold and warns past it", () => {
    expect(overlayWarnRows([], [curve("a")], ds)).toBeNull();
    expect(OVERLAY_WARN_ROWS).toBe(300_000);
    expect(overlayWarnRows([], [curve("a"), curve("b")], ds)).toBe(400_000);
  });

  it("warns only when the change itself adds a real number of rows", () => {
    const before = [curve("big")];
    expect(overlayWarnRows(before, [...before, curve("s")], ds)).toBeNull(); // +20 rows to an already-large graph
    expect(OVERLAY_WARN_MIN_GROWTH).toBeGreaterThan(20);
    expect(overlayWarnRows(before, [...before, curve("a")], ds)).toBe(1_200_000);
  });

  it("does not warn when the change removes or keeps rows", () => {
    const before = [curve("a"), curve("b")];
    expect(overlayWarnRows(before, [curve("a")], ds)).toBeNull();
    expect(overlayWarnRows(before, before, ds)).toBeNull();
  });
});

describe("overlayWarnMessage", () => {
  it("names the row count and the autosave limit in MB", () => {
    const text = overlayWarnMessage(1_234_567);
    expect(text).toContain("1,234,567 rows");
    expect(text).toContain(`${Math.round(IDB_VALUE_LIMIT_BYTES / 1048576)} MB`);
    expect(text).toContain("Autosave may fail");
  });
});
