// "Repeat last action" addresses columns by position: a target whose column there is another quantity is refused.

import { describe, expect, it } from "vitest";

import { meaningRefusal } from "./repeatGuards";
import type { TransformParams } from "./transformRun";
import type { Dataset } from "./types";

const sheet = (id: string, labels: string[], units: string[]): Dataset => ({ id, name: `${id}.csv`, data: { time: [0], values: [labels.map(() => 1)], labels, units, metadata: {} } });
const stack: TransformParams = { op: "stack", channels: [0] };

describe("meaningRefusal", () => {
  const src = sheet("a", ["signal"], ["cts"]);
  it("passes the same column and the source itself", () => {
    expect(meaningRefusal(stack, src, sheet("b", ["Signal"], ["cts"]))).toBeNull();
    expect(meaningRefusal(stack, src, src)).toBeNull();
  });
  it("refuses another name or another unit at the repeated position, naming both", () => {
    expect(meaningRefusal(stack, src, sheet("c", ["noise"], ["cts"]))).toContain("noise");
    expect(meaningRefusal(stack, src, sheet("d", ["signal"], ["kcts"]))).toContain("signal (kcts), but the repeated step read signal (cts)");
  });
  it("leaves a column the target lacks to the existing missing-column refusal", () => {
    expect(meaningRefusal({ op: "stack", channels: [3] }, src, sheet("e", ["x"], [""]))).toBeNull();
  });
});
