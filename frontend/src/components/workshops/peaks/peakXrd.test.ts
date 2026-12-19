import { describe, expect, it } from "vitest";

import { DEFAULT_PEAK_FIND, findOverrides } from "./peakFindParams";
import { kaFor, planFind } from "./peakXrd";

const LINES = { wavelength_a: 1.540598, alpha2: 1.544426, ka2_ratio: 0.5 };
const XRD = { technique: "xrd.powder", ...LINES };

describe("planFind", () => {
  it("sends a powder pattern to the XRD search with the file's lines", () => {
    expect(planFind(XRD, {}, true)).toEqual({
      path: "/api/peaks/find-xrd", extras: { ka1_a: 1.540598, ka2_a: 1.544426, ka2_ratio: 0.5 },
    });
  });
  it("sends no lines when the option is off or the file declares one line", () => {
    expect(planFind(XRD, {}, false).extras).toEqual({});
    expect(planFind({ technique: "xrd.powder", wavelength_a: 1.54 }, {}, true).extras).toEqual({});
  });
  it("keeps the user's find settings and drops the ones the XRD search always sets", () => {
    const over = findOverrides({ ...DEFAULT_PEAK_FIND, snr_threshold: 8, strict_prominence: true });
    expect(planFind(XRD, over, false).extras).toEqual({ snr_threshold: 8 });
  });
  it("leaves other data and the derivative finders on the plain /find", () => {
    expect(planFind({}, {}, true)).toEqual({ path: "/api/peaks/find", extras: {} });
    expect(planFind({ technique: "xrd.powder" }, { finder: "derivative2", smooth_window: 11 }, true)).toEqual({
      path: "/api/peaks/find", extras: { strict_prominence: true, finder: "derivative2", smooth_window: 11 },
    });
  });
});

describe("kaFor", () => {
  it("is the lines when on and null when off", () => {
    expect(kaFor(LINES, true)?.ka2_a).toBe(1.544426);
    expect(kaFor(LINES, false)).toBeNull();
  });
});
