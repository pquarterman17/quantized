import { describe, expect, it } from "vitest";
import wire from "../../../../tests/fixtures/wire/stat_count_step.json";
import { countStep } from "./statRenderSlots";

describe("the n=K caption step", () => {
  it.each(wire.cases)("matches the wire fixture: widest $widest pitch $pitch", (c) => {
    expect(countStep(c.widest, c.pitch, c.gap)).toBe(c.step);
  });
});
