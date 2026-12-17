// F-1450: two columns with one long name ("After" in both sub-groups of mcm Graph124 / Graph125) read "After" twice on the axis,
// as Origin prints them; the " (2)" is the import's dedupe of the dataset label, not Origin's text.
import { describe, expect, it } from "vitest";

import type { DataStruct } from "../../lib/types";
import { withLiveText } from "./statLiveText";
import type { StatDrawData } from "./statRender";
import type { LevelAxes } from "./statStageLevels";

const make = (labels: string[], raw?: string[]): DataStruct => ({
  time: [0, 1], values: labels.map(() => [1, 2]), labels, units: labels.map(() => ""),
  metadata: { origin_column_names: labels.map((_, i) => String.fromCharCode(66 + i)), ...(raw ? { origin_column_labels: raw } : {}) },
}) as unknown as DataStruct;
const axes = (n: number) => ({ flat: { slots: Array.from({ length: n }, (_, c) => ({ key: `ch:${c}`, n: 2, label: String(c), group: 0 })) } }) as unknown as LevelAxes;
const box = (n: number) => ({ mode: "box", boxes: Array.from({ length: n }, (_, i) => ({ label: String(i) })), valueLabel: "v", groupLabel: "channel" }) as unknown as StatDrawData;
const tick = (d: DataStruct) => (withLiveText(box(d.labels.length), d, axes(d.labels.length), { labelRow: "long_name" }) as unknown as { tickText?: string[] }).tickText;

describe("the long-name row of duplicate names", () => {
  it("prints the imported name, not the dedupe suffix", () => {
    const d = make(["Before", "After", "Before (2)", "After (2)"], ["Before", "After", "Before", "After"]);
    expect(tick(d)).toEqual(["Before", "After", "Before", "After"]);
  });
  it("keeps a genuine '(2)' of the file and a dataset with no record of the raw names", () => {
    expect(tick(make(["Run", "Run (2)"], ["Run", "Run (2)"]))).toEqual(["Run", "Run (2)"]);
    expect(tick(make(["Before", "Before (2)"]))).toEqual(["Before", "Before (2)"]); // never guess
  });
});
