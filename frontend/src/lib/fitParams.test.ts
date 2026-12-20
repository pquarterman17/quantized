import { describe, expect, it } from "vitest";

import {
  autoStartRows,
  boundsForWire,
  boundsFromWire,
  parseFitParams,
  resetRows,
  rowsAreDefault,
  rowsFromFitSpec,
  rowsForModel,
  rowsFromModel,
  type FitParamRow,
} from "./fitParams";
import type { FitModel } from "./types";

const gauss: FitModel = {
  name: "Gaussian",
  category: "peak",
  paramNames: ["amp", "center", "sigma"],
  nParams: 3,
  p0: [1, 0, 1],
  lb: [null, null, 0],
  ub: [null, null, null],
};

const lorentz: FitModel = {
  ...gauss,
  name: "Lorentzian",
  paramNames: ["amp", "center", "gamma"],
  p0: [2, 0, 1],
  lb: [null, null, 0],
  ub: [null, null, null],
};

describe("rowsFromModel", () => {
  it("seeds bounds from the registry and leaves every start blank (automatic)", () => {
    expect(rowsFromModel(gauss)).toEqual([
      { name: "amp", start: "", min: "", max: "", fixed: false },
      { name: "center", start: "", min: "", max: "", fixed: false },
      { name: "sigma", start: "", min: "0", max: "", fixed: false },
    ]);
  });

  it("is empty with no model", () => {
    expect(rowsFromModel(undefined)).toEqual([]);
  });
});

describe("rowsFromFitSpec", () => {
  it("restores recorded starts, bounds, and held parameters over model defaults", () => {
    expect(rowsFromFitSpec(gauss, {
      model: "Gaussian", p0: [9, 4, 2], lower: [0, null, 0.5], upper: [10, 5, null], fixed: [false, true, false],
    })).toEqual([
      { name: "amp", start: "9", min: "0", max: "10", fixed: false },
      { name: "center", start: "4", min: "", max: "5", fixed: true },
      { name: "sigma", start: "2", min: "0.5", max: "", fixed: false },
    ]);
  });
});

describe("rowsForModel", () => {
  it("KEEPS an edit for a parameter that survives the model change", () => {
    // Models share names (amp, center); discarding a hand-tuned start when
    // flipping Gaussian->Lorentzian would throw away work just done.
    const edited = rowsFromModel(gauss).map((r) =>
      r.name === "amp" ? { ...r, start: "42" } : r,
    );
    const next = rowsForModel(lorentz, edited);
    expect(next.find((r) => r.name === "amp")?.start).toBe("42");
  });

  it("does not carry the previous model's untouched defaults as if they were edits", () => {
    const next = rowsForModel(lorentz, rowsFromModel({ ...gauss, p0: [5, 3, 1] }), { ...gauss, p0: [5, 3, 1] });
    expect(next.find((r) => r.name === "amp")?.start).toBe(""); // still automatic, not Gaussian's 5
    expect(rowsAreDefault(next, lorentz)).toBe(true);
  });

  it("seeds a genuinely new parameter from the new model", () => {
    const next = rowsForModel(lorentz, rowsFromModel(gauss));
    expect(next.find((r) => r.name === "gamma")?.min).toBe("0");
    expect(next.map((r) => r.name)).toEqual(["amp", "center", "gamma"]);
  });
});

describe("resetRows", () => {
  it("discards edits", () => {
    const edited: FitParamRow[] = [{ name: "amp", start: "99", min: "1", max: "2", fixed: true }];
    expect(resetRows(gauss)).not.toEqual(edited);
    expect(resetRows(gauss)[0].start).toBe("");
  });
});

describe("parseFitParams", () => {
  it("parses starts and bounds", () => {
    const rows = rowsFromModel(gauss);
    const out = parseFitParams(rows, gauss);
    expect(out.p0).toEqual([1, 0, 1]);
    expect(out.lower).toEqual([-Infinity, -Infinity, 0]);
    expect(out.upper).toEqual([Infinity, Infinity, Infinity]);
    expect(out.error).toBeUndefined();
  });

  it("treats a blank bound as unbounded, not as zero", () => {
    const rows = rowsFromModel(gauss).map((r) => ({ ...r, min: "", max: "" }));
    const out = parseFitParams(rows, gauss);
    expect(out.lower).toEqual([-Infinity, -Infinity, -Infinity]);
  });

  it("falls back to the model default for a blank start", () => {
    const rows = rowsFromModel(gauss).map((r) => ({ ...r, start: "" }));
    expect(parseFitParams(rows, gauss).p0).toEqual([1, 0, 1]);
  });

  it("REFUSES min above max, the one mistake that just fails confusingly", () => {
    const rows = rowsFromModel(gauss).map((r) =>
      r.name === "amp" ? { ...r, min: "5", max: "1" } : r,
    );
    expect(parseFitParams(rows, gauss).error).toContain("min is above max");
  });

  it("refuses a HELD start outside its own bounds (the engine would clip it)", () => {
    const rows = rowsFromModel(gauss).map((r) =>
      r.name === "amp" ? { ...r, start: "5", max: "2", fixed: true } : r,
    );
    expect(parseFitParams(rows, gauss).error).toBe("amp: held at 5, outside its bounds");
    const free = rows.map((r) => ({ ...r, fixed: false }));
    expect(parseFitParams(free, gauss).error).toBeUndefined();
  });

  it("refuses unparseable numbers, naming the parameter", () => {
    const rows = rowsFromModel(gauss).map((r) =>
      r.name === "center" ? { ...r, start: "abc" } : r,
    );
    expect(parseFitParams(rows, gauss).error).toBe("center: start is not a number");
  });

  it("refuses an all-fixed table rather than sending a no-op fit", () => {
    const rows = rowsFromModel(gauss).map((r) => ({ ...r, fixed: true }));
    // One wording with the equation table (lib/paramRowCheck, P2.7 review).
    expect(parseFitParams(rows, gauss).error).toBe("every parameter is held — nothing left to fit");
  });

  it("allows SOME parameters fixed", () => {
    const rows = rowsFromModel(gauss).map((r, i) => ({ ...r, fixed: i === 0 }));
    const out = parseFitParams(rows, gauss);
    expect(out.error).toBeUndefined();
    expect(out.fixed).toEqual([true, false, false]);
  });

  it("is empty with no model", () => {
    expect(parseFitParams([], undefined).p0).toEqual([]);
  });
});

describe("auto starts in an edited table", () => {
  // Live check: holding one parameter (or typing one start) sent the static
  // registry defaults for every other start (centre 0, width 1) and the fit
  // fell apart, while the untouched table fitted from the data-driven guess.
  it("an unchosen (blank) start takes the guess; typed and held ones do not", () => {
    const rows = rowsFromModel(gauss);
    rows[0] = { ...rows[0]!, start: "5" }; // typed
    rows[2] = { ...rows[2]!, start: "" }; // cleared
    expect(autoStartRows(rows, gauss)).toEqual([1, 2]);
    const held = rows.map((r, i) => (i === 1 ? { ...r, fixed: true } : r));
    expect(autoStartRows(held, gauss)).toEqual([2]);
    expect(parseFitParams(rows, gauss, [4.9, 10, 1.5]).p0).toEqual([5, 10, 1.5]);
    // Without a guess the registry default still fills a blank (old behaviour).
    expect(parseFitParams(rows, gauss).p0).toEqual([5, 0, 1]);
  });

  it("a non-finite guess (null on the wire) leaves that row on the registry default", () => {
    const rows = rowsFromModel(gauss).map((r, i) => (i === 0 ? { ...r, start: "5" } : r));
    expect(parseFitParams(rows, gauss, [5, null as unknown as number, 2]).p0).toEqual([5, 0, 2]);
  });

  it("clips an auto start into the user's bounds rather than refusing the fit", () => {
    const rows = rowsFromModel(gauss).map((r, i) => (i === 1 ? { ...r, min: "8", max: "12" } : r));
    const parsed = parseFitParams(rows, gauss, [5, 20, 1.5]);
    expect(parsed.error).toBeUndefined();
    expect(parsed.p0).toEqual([5, 12, 1.5]);
  });
});

describe("a typed start always registers", () => {
  // Pass 19: typing 1 into a start box that already showed 1 sent the automatic 0.30007.
  it("a typed start equal to the model's registry default is used as typed, not replaced by the guess", () => {
    const rows = rowsFromModel(gauss).map((r, i) => (i === 0 ? { ...r, start: String(gauss.p0[0]) } : r));
    expect(autoStartRows(rows, gauss)).toEqual([1, 2]);
    expect(rowsAreDefault(rows, gauss)).toBe(false);
    expect(parseFitParams(rows, gauss, [0.30007, 7, 1.5]).p0).toEqual([gauss.p0[0], 7, 1.5]);
  });
});

describe("rowsAreDefault", () => {
  it("is true for untouched rows", () => {
    expect(rowsAreDefault(rowsFromModel(gauss), gauss)).toBe(true);
  });

  it("is false once a start, bound or fixed flag is changed", () => {
    const base = rowsFromModel(gauss);
    expect(rowsAreDefault(base.map((r, i) => (i ? r : { ...r, start: "9" })), gauss)).toBe(false);
    expect(rowsAreDefault(base.map((r, i) => (i ? r : { ...r, max: "9" })), gauss)).toBe(false);
    expect(rowsAreDefault(base.map((r, i) => (i ? r : { ...r, fixed: true })), gauss)).toBe(false);
  });
});

describe("bounds wire round-trip", () => {
  it("maps infinities to null, because JSON has no Infinity literal", () => {
    // Relying on JSON.stringify's silent Infinity->null is how a bound becomes
    // garbage; do it explicitly and reverse it explicitly.
    expect(boundsForWire([-Infinity, 0, Infinity])).toEqual([null, 0, null]);
  });

  it("restores the correct SIGN of infinity on the way back", () => {
    expect(boundsFromWire([null, 0], -1)).toEqual([-Infinity, 0]);
    expect(boundsFromWire([null, 0], 1)).toEqual([Infinity, 0]);
  });

  it("passes undefined through", () => {
    expect(boundsFromWire(undefined, 1)).toBeUndefined();
  });
});

describe("a model that holds parameters by default", () => {
  const model = { name: "m", category: "c", paramNames: ["scale", "contrast"], nParams: 2, p0: [0.01, 3], lb: [0, null], ub: [null, null], hold: [false, true], note: "why" };
  it("seeds the held row at its value, held, and is never the untouched default (the hold must ride the request)", () => {
    const rows = rowsFromModel(model);
    expect(rows[1]).toMatchObject({ start: "3", fixed: true });
    expect(rows[0]).toMatchObject({ start: "", fixed: false });
    expect(rowsAreDefault(rows, model)).toBe(false);
    expect(parseFitParams(rows, model).fixed).toEqual([false, true]);
  });
});
