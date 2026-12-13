// The plan reads an axis band the way `scaledAxis` draws it (`axisBandPx`): one formula, pinned here against the drawing itself, so a change to either
// shows up. Before this, the plan took a share of the measured total and missed the tick-number floor and the 8 px minimums: a histogram strip's real
// bottom band (21 + 14 px at the 0.65 floor) was larger than the 27 px gap the plan had judged it to fit (SOP_meas Graph54 at 760 x 600).
import { describe, expect, it } from "vitest";

import { axisBandPx, DROP_LINES, DROP_TICKS, DROP_TITLE, extraLinesPx, panelBandInfo, scaledAxis, scaledOuts, SCREEN_K, type AxisRaw, type BandFrame } from "./panelBandScale";

const AXES = [
  { size: 40, labelSize: 22, ticks: { size: 10 }, gap: 5, font: "13px Arimo", labelFont: "15px Arimo", label: "State of Power (W)" },
  { size: 48, labelSize: 30, ticks: { size: 10 }, gap: 5, font: "13px Arimo", labelFont: "15px Arimo", label: "A longer title that wrapped", _qzLines: ["x"], _qzFull: "A longer title that wrapped x" },
  { size: 30, labelSize: 18, font: "11px Arimo", labelFont: "12px Arimo", label: "% error" },
];
const raw = (a: (typeof AXES)[number]): AxisRaw => panelBandInfo({ axes: [a] }).xRaw!;

describe("axisBandPx", () => {
  it.each(AXES.flatMap((a, i) => [1, 0.9, 0.8, 0.65].flatMap((s) => [0, DROP_TICKS, DROP_TITLE, DROP_LINES, DROP_TICKS | DROP_TITLE].map((d) => ({ i, a, s, d })))))(
    "axis $i at scale $s drop $d is the band scaledAxis draws (bottom and side)",
    ({ a, s, d }) => {
      for (const horizontal of [true, false]) {
        const drawn = scaledAxis({ ...a } as never, s, d, null, SCREEN_K, horizontal) as { size: number; labelSize: number };
        const extra = extraLinesPx(1 + ((a as { _qzLines?: string[] })._qzLines?.length ?? 0), 15);
        expect(axisBandPx(raw(a), s, d, SCREEN_K, horizontal, a === AXES[1] ? extra : 0)).toBe(drawn.size + drawn.labelSize);
      }
    },
  );

  it("a strip's bottom band at the floor holds its tick numbers and its title: 35 px, not the share the old rule gave", () => {
    const strip = { size: 30, labelSize: 22, ticks: { size: 10 }, gap: 5, font: "13px Arimo", labelFont: "14px Arimo", label: "% error" };
    const f: BandFrame = { inset: false, out: { l: 0, t: 0, r: 0, b: 52 }, xTick: 30 / 52, yTick: 1, xTitleLen: 0, yTitleLen: 0, xTitlePx: 14, yTitlePx: 14, xLines: 1, yLines: 1, xRaw: raw(strip) };
    const [exact] = scaledOuts([f], 0.65, [0], [0], SCREEN_K);
    const [share] = scaledOuts([{ ...f, xRaw: undefined }], 0.65, [0], [0], SCREEN_K);
    expect(exact.b).toBeGreaterThan(share.b); // the plan now sees the room the drawing takes
    expect(exact.b).toBeGreaterThanOrEqual(8 + 21);
  });
});
