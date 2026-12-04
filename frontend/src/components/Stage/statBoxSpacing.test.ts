// The spacing of a box plot (plan item 53): the gap between groups and the pitch inside a group laid over the draw's slots, and what stands
// on the plot (notes pinned to a box, the plot's own brackets, the frame's x map) following the boxes where they stand.

import { describe, expect, it } from "vitest";

import { pinAt, pinShift } from "../../lib/statNotePin";
import { resolveStatMarks } from "../../lib/statMarks";
import { boxStatsClient } from "../../lib/statstage";
import type { AxisSlot } from "../../lib/groupAxis";
import { withBoxSpacing } from "./statBoxSpacing";
import { noteFrame, hasFrame } from "./statNoteFrame";
import { slotPlan } from "./statRenderSlots";
import type { StatDrawData, StatPainted } from "./statRender";

const slot = (label: string, group: number, extra: Partial<AxisSlot> = {}): AxisSlot => ({ label, group, n: 5, nonFinite: 0, excluded: 0, absent: false, key: `label:${label}`, ...extra });
const boxes = (labels: string[]) => labels.map((l, i) => boxStatsClient([i, i + 1, i + 2, i + 3, i + 5], 1.5, l));
const base = (labels: string[], slots: AxisSlot[], nestLabel?: string): Extract<StatDrawData, { mode: "box" }> => ({ mode: "box", boxes: boxes(labels), valueLabel: "v", groupLabel: "g", slots, ...(nestLabel ? { nestLabel } : {}) });
const marks = (looks: unknown) => resolveStatMarks("box", { seriesLooks: looks });

describe("withBoxSpacing", () => {
  it("leaves a plot with no gap (and no pitch on a nested axis) as it is", () => {
    const d = base(["a", "b"], [slot("a", 0), slot("b", 1)]);
    expect(withBoxSpacing(d, marks({ "*": { width: 40 } }), undefined)).toBe(d);
    expect(withBoxSpacing(d, undefined, undefined)).toBe(d);
    expect(withBoxSpacing(d, marks({ "*": { gap: 50 } }), { groupPitch: 0.8 })).not.toBe(d); // a gap moves the boxes
  });

  it("puts every box a slot plus the gap apart and widens the axis", () => {
    const d = base(["a", "b", "c"], [slot("a", 0), slot("b", 1), slot("c", 2)]);
    const out = withBoxSpacing(d, marks({ "*": { gap: 140, width: 60 } }), undefined) as typeof d;
    const xs = out.slots!.map((s) => s.x!);
    expect(xs[1]! - xs[0]!).toBeCloseTo(0.6 + 1.4, 9);
    expect(out.slots![0]!.span).toBeCloseTo(3 * 2, 9);
    // the slots the stage draws: a box keeps its width in slot units on the wider axis
    const plan = slotPlan(out.slots, ["a", "b", "c"]);
    expect(plan.span).toBeCloseTo(6, 9);
    expect(plan.slots[1]!.halfWidth * 6).toBeCloseTo(0.3, 9);
    expect(plan.slots[0]!.cx).toBeCloseTo((xs[0]! - 0.5) / 6, 9);
  });

  it("groups by the outer level of a nested axis and applies the pitch there", () => {
    const labels = ["x / n = 1", "x / n = 2", "y / n = 1", "y / n = 2"];
    const d = base(labels, labels.map((l, i) => slot(l, i)), "n");
    const out = withBoxSpacing(d, undefined, { groupPitch: 0.5 }) as typeof d;
    const xs = out.slots!.map((s) => s.x!);
    expect(xs[1]! - xs[0]!).toBeCloseTo(0.5, 9); // inside a group
    expect(xs[2]! - xs[1]!).toBeGreaterThan(0.5); // between groups
    expect(out.slots![0]!.span).toBeGreaterThan(0);
  });

  it("groups by an Origin page's comments and drops its stars, which are measured on the even axis", () => {
    const d = {
      ...base(["a", "b", "c"], [slot("a", 0, { run: "g1" }), slot("b", 1, { run: "g1" }), slot("c", 2, { run: "g2" })]),
      pageMarks: { legend: null, stars: [{ x: 1, y: 2, text: "*", anchor: "tc" }], brackets: [], note: null, slots: 3 },
    } as unknown as Extract<StatDrawData, { mode: "box" }>;
    const out = withBoxSpacing(d, marks({ "*": { gap: 100 } }), { groupPitch: 0.8 }) as unknown as { slots: AxisSlot[]; pageMarks: { stars: unknown[]; note: string } };
    expect(out.slots[1]!.x! - out.slots[0]!.x!).toBeCloseTo(0.8, 9);
    expect(out.pageMarks.stars).toEqual([]);
    expect(out.pageMarks.note).toMatch(/gap between groups/);
  });
});

describe("what stands on the plot follows the boxes", () => {
  it("maps a note's x through the span and the pin through the box's place", () => {
    const d = base(["a", "b", "c"], [slot("a", 0), slot("b", 1), slot("c", 2)]);
    const out = withBoxSpacing(d, marks({ "*": { gap: 140 } }), undefined) as typeof d;
    const painted = { rect: { x: 50, y: 20, w: 600, h: 300 }, w: 700, h: 340, axes: { y: { domain: [0, 10], reversed: false } } } as unknown as StatPainted;
    const frame = noteFrame(out, painted);
    expect(hasFrame(frame)).toBe(true);
    if (!hasFrame(frame)) return;
    const xs = out.slots!.map((s) => s.x!);
    expect(frame.xs).toEqual(xs);
    // the plot's left edge is x = 0.5 and its right edge 0.5 + span
    expect(frame.xVal(frame.rect.x)).toBeCloseTo(0.5, 9);
    expect(frame.xVal(frame.rect.x + frame.rect.w)).toBeCloseTo(0.5 + out.slots![0]!.span!, 9);
    // a note written beside box 2 (pinned at slot 2) is drawn where box 2 stands now
    const look = { pin: pinAt(xs[1]! + 0.05, frame.keys!, frame.xs) };
    expect(look.pin.startsWith("2|")).toBe(true);
    expect(pinShift({ id: "n", anchor: "data", look }, frame.keys!, frame.xs)).toBeCloseTo(xs[1]! - 2, 9);
    expect(pinShift({ id: "n", anchor: "data", look }, frame.keys!)).toBe(0); // the even layout: no shift
  });
});
