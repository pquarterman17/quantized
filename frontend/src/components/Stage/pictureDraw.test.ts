// A true-colour picture on the canvas, judged by the calls it makes: ONE plain drawImage of the stored copy at its frame (no flip, no
// transform: the top row of the stored picture is the top of the frame), the ticks of the wire fixture at the right pixels, notes inside.
import { describe, expect, it } from "vitest";

import { pictureFrame, readPicture, type PictureBlock } from "../../lib/picture";
import { drawPicture } from "./pictureDraw";

type Call = [string, ...unknown[]];
function recorder(): { ctx: CanvasRenderingContext2D; calls: Call[] } {
  const calls: Call[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => {
      if (k === "measureText") return (s: string) => ({ width: s.length * 7 });
      if (k in t) return t[k];
      return (...a: unknown[]) => { calls.push([k, ...a]); };
    },
    set: (t, k: string, v) => { t[k] = v; calls.push([`set ${k}`, v]); return true; },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}
const block = (over: Record<string, unknown> = {}): PictureBlock =>
  readPicture({ picture: { v: 1, png: "iVBORw0KGgo=", width: 400, height: 300, shownWidth: 400, shownHeight: 300, mode: "RGB", notes: [], x: [0, 400], y: [0, 300], ...over } })!;
const ink = { ink: "#fff", muted: "#999", bg: "#000" };
const image = {} as CanvasImageSource;
const names = (calls: Call[], n: string) => calls.filter((c) => c[0] === n);

describe("drawPicture", () => {
  it("paints the stored copy once, upright, at its frame, with no transform before it", () => {
    const { ctx, calls } = recorder();
    const f = drawPicture(ctx, image, block(), 900, 600, ink);
    const draws = names(calls, "drawImage");
    expect(draws).toHaveLength(1);
    expect(draws[0]).toEqual(["drawImage", image, f.x, f.y, f.w, f.h]);
    expect(f).toEqual(pictureFrame(900, 600, 400, 300));
    const before = calls.slice(0, calls.indexOf(draws[0]!)).map((c) => c[0]);
    for (const t of ["scale", "rotate", "transform", "setTransform", "translate"]) expect(before).not.toContain(t);
  });

  it("puts the x tick labels under the frame at their values and the y labels left of it, top value highest", () => {
    const { ctx, calls } = recorder();
    const f = drawPicture(ctx, image, block(), 900, 600, ink);
    const texts = names(calls, "fillText");
    const x100 = texts.find((c) => c[1] === "100" && c[3] === f.y + f.h + 6)!;
    expect(x100[2]).toBeCloseTo(f.x + f.w * 0.25, 6); // 100 of 0..400
    const y200 = texts.find((c) => c[1] === "200" && c[2] === f.x - 7)!;
    expect(y200[3]).toBeCloseTo(f.y + f.h / 3, 6); // 200 of 0..300 counted from the TOP edge down: a third of the way
    expect(texts.some((c) => c[1] === "X (px)")).toBe(true);
  });

  it("reversed limits move the numbers and not the picture", () => {
    const a = recorder();
    const b = recorder();
    drawPicture(a.ctx, image, block(), 900, 600, ink);
    drawPicture(b.ctx, image, block({ x: [400, 0], y: [300, 0] }), 900, 600, ink);
    expect(names(a.calls, "drawImage")).toEqual(names(b.calls, "drawImage"));
    const f = pictureFrame(900, 600, 400, 300);
    const x100 = names(b.calls, "fillText").find((c) => c[1] === "100")!;
    expect(x100[2]).toBeCloseTo(f.x + f.w * 0.75, 6);
  });

  it("names the unit in the axis titles, and the bar's unit is the X unit however it is changed afterwards", () => {
    const texts = (over: Record<string, unknown>) => {
      const { ctx, calls } = recorder();
      drawPicture(ctx, image, block({ x: [0, 45], scaleBar: { corner: "br", color: "#ffffff" }, ...over }), 900, 600, ink);
      return names(calls, "fillText").map((c) => c[1]);
    };
    const nm = texts({ xUnit: "nm", yUnit: "nm" });
    expect(nm).toContain("X (nm)");
    expect(nm).toContain("Y (nm)");
    expect(nm).toContain("10 nm");
    expect(texts({ xUnit: "µm", yUnit: "µm" })).toContain("10 µm"); // unit changed with the bar on
    const none = texts({ xUnit: "", yUnit: "" }); // unit removed: the number alone, titles without brackets
    expect(none).toContain("10");
    expect(none).toContain("X");
    expect(texts({}).some((t) => t === "10 px")).toBe(true); // the default is pixels, on both axes
  });

  it("draws no bar when X and Y have different units", () => {
    const { ctx, calls } = recorder();
    drawPicture(ctx, image, block({ x: [0, 45], xUnit: "nm", scaleBar: { corner: "br", color: "#ffffff" } }), 900, 600, ink);
    expect(names(calls, "rect")).toHaveLength(1); // only the notes' clip
  });

  it("draws the scale bar and the notes inside the frame only", () => {
    const { ctx, calls } = recorder();
    drawPicture(ctx, image, block({ scaleBar: { corner: "bl", color: "#ffffff" }, texts: [{ x: 200, y: 150, text: "peak" }] }), 900, 600, ink);
    const rects = names(calls, "rect");
    expect(rects.length).toBeGreaterThanOrEqual(2); // the bar's clip and the notes' clip
    expect(names(calls, "fillText").some((c) => c[1] === "peak")).toBe(true);
    expect(names(calls, "fillText").some((c) => typeof c[1] === "string" && /px$/.test(c[1]))).toBe(true); // "100 px"
  });
});
