// Tick names an Origin page takes from a dataset it does not plot (F-1321): tick k is name k, whichever column stands there.
import { describe, expect, it } from "vitest";
import { cleanDist2Extra } from "../../lib/statDist2Extra";
import type { DataStruct } from "../../lib/types";
import { axisLabelsOf } from "./statDrawMarks";
import { withLiveText } from "./statLiveText";
import type { StatDrawData } from "./statRender";
import type { LevelAxes } from "./statStageLevels";

const data = { time: [0], values: [[1, 2, 3]], labels: ["A", "B", "C"], units: ["", "", ""], metadata: {} } as unknown as DataStruct;
const axes = (chans: number[]) => ({ flat: { slots: chans.map((c) => ({ key: `ch:${c}`, n: 5, label: String(c), group: 0 })) } }) as unknown as LevelAxes;
const violin = (n: number) => ({ mode: "violin", violins: Array.from({ length: n }, (_, i) => ({ label: `c${i}` })), valueLabel: "v", groupLabel: "channel" }) as unknown as StatDrawData;
const NAMES = ["0-10 cm", "10-30 cm", ">30 cm"];

describe("tick names from a dataset", () => {
  it("names the slots in order, on screen and for the export", () => {
    const d = withLiveText(violin(3), data, axes([0, 1, 2]), { tickNames: NAMES });
    expect(axisLabelsOf(d)).toEqual(NAMES);
  });
  it("keeps a name with its place when the columns are reordered", () => {
    const d = withLiveText(violin(3), data, axes([2, 1, 0]), { tickNames: NAMES });
    expect(axisLabelsOf(d)).toEqual(NAMES);
  });
  it("draws the column names when the names do not cover the slots", () => {
    const d = withLiveText(violin(3), data, axes([0, 1, 2]), { tickNames: NAMES.slice(0, 2) });
    expect(axisLabelsOf(d)).toEqual(["c0", "c1", "c2"]);
  });
  it("is cleaned where a document is read", () => {
    expect(cleanDist2Extra({ tickNames: NAMES })?.tickNames).toEqual(NAMES);
    expect(cleanDist2Extra({ tickNames: ["ok", 3] })?.tickNames).toBeUndefined();
    expect(cleanDist2Extra({ tickNames: [] })?.tickNames).toBeUndefined();
  });
});
