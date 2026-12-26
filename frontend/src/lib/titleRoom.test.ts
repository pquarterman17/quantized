// The room a plot title takes (lib/titleRoom). jsdom lays nothing out, so the title's height is worked out from its own style here:
// `CHARS` letters of 20 px to the full width, a line for every wrap and every typed break.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { titleRoom } from "./titleRoom";

const CHARS = 40;
let width = 1; // of the full one
let host: HTMLElement, title: HTMLElement;

const px = (v: string, or: number): number => parseFloat(v) || or;
function height(el: HTMLElement): number {
  if (!el.textContent) return 0;
  const size = px(el.style.fontSize, 20), line = px(el.style.lineHeight, 20);
  const lines = el.textContent.split("\n").reduce((n, t) => n + Math.ceil(t.length / ((CHARS * width * 20) / size)), 0);
  return Math.min(lines, Number(el.style.webkitLineClamp) || lines) * line + 4;
}

beforeEach(() => {
  width = 1;
  document.body.innerHTML = '<style>.u-title { font-size: 20px; line-height: 20px }</style><div id="h"><div class="u-title"></div></div>';
  host = document.getElementById("h")!;
  title = host.firstElementChild as HTMLElement;
  Object.defineProperty(host, "clientHeight", { configurable: true, value: 300 });
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) { return height(this); });
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(() => Math.round(800 * width));
});
afterEach(() => vi.restoreAllMocks());
const room = (text: string, font?: { size?: number }) => {
  title.textContent = text;
  return titleRoom(host, text, font);
};

describe("titleRoom", () => {
  it("is nothing without a title, and one line's band for a short one", () => {
    expect(room("")).toBe(0);
    expect(room("Short")).toBe(24);
  });
  it("is every line a long title wraps to, measured again when the plot gets narrower or wider", () => {
    const long = "x".repeat(70);
    expect(room(long)).toBe(52); // two lines of 24 px: lines under each other are set wider than the one line's 20 px, or they would touch
    width = 0.5;
    expect(room(long)).toBe(100);
    width = 1;
    expect(room(long)).toBe(52);
  });
  it("counts a typed line break", () => expect(room("one\ntwo")).toBe(52));
  it("takes at most half the height: the text gets smaller, then ends in an ellipsis", () => {
    room("x".repeat(40 * 8)); // 196 px of 300
    expect(title.style.fontSize).toBe("16px");
    expect(title.offsetHeight).toBeLessThanOrEqual(150);
    expect(room("x".repeat(40 * 30))).toBeLessThanOrEqual(150);
    expect(title.style.fontSize).toBe("14px");
    expect(Number(title.style.webkitLineClamp)).toBe(8);
    expect(room("Short")).toBe(24); // and all of it goes with a shorter text
    expect([title.style.fontSize, title.style.lineHeight, title.style.webkitLineClamp, title.style.overflow]).toEqual(["", "", "", ""]);
  });
  it("leaves a short plot its axes and a frame: one line's band is all a long title gets there", () => {
    for (const [height, most] of [[139, 24], [180, 60], [40, 20]]) {
      Object.defineProperty(host, "clientHeight", { configurable: true, value: height });
      for (const text of ["one\ntwo", "x".repeat(400)]) expect(room(text)).toBeLessThanOrEqual(most);
    }
    expect(room("Short")).toBeGreaterThan(0);
  });
  it("keeps the size the user set until it does not fit", () => {
    expect(room("Short", { size: 40 })).toBe(54);
    expect(title.style.fontSize).toBe("40px");
  });
  it("comes to rest: over the same box the room never shrinks again", () => {
    expect(room("x".repeat(70))).toBe(52);
    expect(titleRoom(host, "x".repeat(70), undefined)).toBe(52);
    title.textContent = "x".repeat(30); // the same element a little narrower than a wrap: a pixel of the plot's edge moved it
    expect(titleRoom(host, "x".repeat(70), undefined)).toBe(52);
  });
  it("gives the estimate while nothing is laid out", () => {
    title.remove();
    expect(titleRoom(host, "Soon", { size: 40 })).toBe(54);
  });
});
