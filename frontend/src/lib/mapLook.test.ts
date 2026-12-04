import { describe, expect, it } from "vitest";

import { COLORMAPS } from "./colormap";
import {
  cleanMapLook, cleanMapLooks, expandStops, pagePaletteInUse, paintLook, rampPosition, resolveBar, resolveCmap, sameLook,
} from "./mapLook";

describe("cleanMapLook: a saved look is untrusted", () => {
  it("keeps what is valid, drops the rest, never throws", () => {
    const hostile: unknown[] = [null, undefined, 3, "x", [], [1], {}, { palette: 5 }, { bar: [] }, { palette: { name: 7, stops: "no", centre: "3", under: "red" }, bar: { side: "up", width: "wide" } }];
    for (const h of hostile) expect(cleanMapLook(h)).toBeUndefined();
  });

  it("validates each palette field on its own", () => {
    const look = cleanMapLook({
      palette: {
        name: "plasma", reverse: "yes", centre: 2, under: "#FF00FF", over: "#12345", bad: 5,
        stops: [{ at: 1, color: "#000000" }, { at: -1, color: "#111111" }, { at: 0.2, color: "#ffffff" }, { at: 0.5, color: "zzz" }, null, { at: Number.NaN, color: "#222222" }],
      },
    });
    expect(look).toEqual({ palette: { name: "plasma", centre: 2, under: "#ff00ff", stops: [{ at: 0.2, color: "#ffffff" }, { at: 1, color: "#000000" }] } });
  });

  it("an unknown palette name, or fewer than two valid stops, is dropped (the map keeps its colormap)", () => {
    expect(cleanMapLook({ palette: { name: "nope" } })).toBeUndefined();
    expect(cleanMapLook({ palette: { stops: [{ at: 0, color: "#000000" }] } })).toBeUndefined();
  });

  it("clamps the bar's numbers and drops defaults and junk", () => {
    expect(cleanMapLook({ bar: { side: "left", width: 500, length: 1, digits: 99.4, size: 1, step: -2, format: "hex", show: true } })).toEqual({
      bar: { side: "left", width: 50, length: 10, digits: 8, size: 4 },
    });
    expect(cleanMapLook({ bar: { side: "right", width: 5, length: 100 } })).toBeUndefined();
    expect(cleanMapLook({ bar: { show: false } })).toEqual({ bar: { show: false } });
  });

  it("cleans every view at the file boundary and leaves a view without a look alone", () => {
    const plain: { colormap: string; look?: unknown } = { colormap: "viridis" };
    const out = cleanMapLooks<{ colormap: string; look?: unknown }>({ a: plain, b: { colormap: "gray", look: { bar: { side: "top" } } }, c: { colormap: "gray", look: { bar: { side: "up" } } } });
    expect(out.a).toBe(plain);
    expect(out.b.look).toEqual({ bar: { side: "top" } });
    expect("look" in out.c).toBe(false);
  });

  it("compares by value", () => {
    expect(sameLook({ bar: { side: "top" } }, { bar: { side: "top" } })).toBe(true);
    expect(sameLook(undefined, { bar: { side: "top" } })).toBe(false);
  });
});

describe("the ramp", () => {
  const page: [number, number, number][] = [[255, 0, 0], [0, 0, 255]];
  it("an untouched map keeps its exact ramp: the colormap name, or the page's list while the default is chosen", () => {
    expect(resolveCmap("magma", null, undefined)).toBe("magma");
    expect(resolveCmap("viridis", page, undefined)).toBe(page);
    expect(resolveCmap("magma", page, undefined)).toBe("magma");
    expect(resolveCmap("magma", null, { under: "#000000" })).toBe("magma");
  });

  it("reverses a built-in palette, the page's list and the user's stops", () => {
    expect(resolveCmap("gray", null, { reverse: true })).toEqual([[255, 255, 255], [0, 0, 0]]);
    expect(resolveCmap("viridis", page, { reverse: true })).toEqual([[0, 0, 255], [255, 0, 0]]);
    expect(resolveCmap("viridis", null, { stops: [{ at: 0, color: "#000000" }, { at: 1, color: "#ffffff" }], reverse: true }).slice(0, 1)).toEqual([[255, 255, 255]]);
  });

  it("a named palette wins over the page's list; the user's stops win over both", () => {
    expect(resolveCmap("viridis", page, { name: "viridis" })).toEqual([...COLORMAPS.viridis]);
    expect(resolveCmap("viridis", page, { name: "plasma" })).not.toBe(page);
    const own = resolveCmap("viridis", page, { name: "plasma", stops: [{ at: 0, color: "#00ff00" }, { at: 1, color: "#00ff00" }] });
    expect(own[0]).toEqual([0, 255, 0]);
  });

  it("expands stops by position, holding the end colours outside them", () => {
    const r = expandStops([{ at: 0.5, color: "#000000" }, { at: 1, color: "#ffffff" }], 5);
    expect(r).toEqual([[0, 0, 0], [0, 0, 0], [0, 0, 0], [128, 128, 128], [255, 255, 255]]);
  });

  it("the page's list is drawn only while nothing replaces it", () => {
    expect(pagePaletteInUse("viridis", page, undefined)).toBe(page);
    expect(pagePaletteInUse("viridis", page, { palette: { reverse: true } })).toBeUndefined();
    expect(pagePaletteInUse("viridis", page, { palette: { under: "#000000" } })).toBe(page);
    expect(pagePaletteInUse("gray", page, undefined)).toBeUndefined();
  });
});

describe("rampPosition", () => {
  it("is linear without a centre and not clamped", () => {
    expect(rampPosition(5, 0, 10, false, null)).toBe(0.5);
    expect(rampPosition(-5, 0, 10, false, null)).toBe(-0.5);
    expect(rampPosition(15, 0, 10, false, null)).toBe(1.5);
  });
  it("puts the centre at the middle of the ramp, in two linear halves", () => {
    expect(rampPosition(3, 0, 10, false, 3)).toBe(0.5);
    expect(rampPosition(0, 0, 10, false, 3)).toBe(0);
    expect(rampPosition(10, 0, 10, false, 3)).toBe(1);
    expect(rampPosition(6.5, 0, 10, false, 3)).toBeCloseTo(0.75, 12);
  });
  it("ignores a centre outside the range", () => {
    expect(rampPosition(5, 0, 10, false, 30)).toBe(0.5);
  });
  it("works on the logarithms under a log scale and refuses a non-positive value", () => {
    expect(rampPosition(10, 1, 1000, true, 10)).toBe(0.5);
    expect(rampPosition(100, 1, 1000, true, 10)).toBeCloseTo(0.75, 12);
    expect(rampPosition(0, 1, 1000, true, null)).toBeNull();
    expect(rampPosition(Number.NaN, 0, 1, false, null)).toBeNull();
  });
});

describe("paint extras and the resolved bar", () => {
  it("no extras, no paint look", () => {
    expect(paintLook(undefined)).toBeNull();
    expect(paintLook({ name: "plasma", reverse: true })).toBeNull();
    expect(paintLook({ under: "#ff0000", centre: 2 })).toEqual({ under: [255, 0, 0], over: null, bad: null, centre: 2 });
  });
  it("no saved bar option is no resolved bar (the legacy bar), and defaults fill in the rest", () => {
    expect(resolveBar(undefined)).toBeUndefined();
    expect(resolveBar({ side: "top" })).toMatchObject({ show: true, side: "top", width: 5, length: 100, title: null, step: null, bold: false });
    expect(resolveBar({ show: false })?.show).toBe(false);
  });
});
