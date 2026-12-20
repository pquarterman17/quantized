import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useRevealAfterRun } from "./useRevealAfterRun";

// jsdom has no layout: give the result and its scroll parent boxes by hand.
let scrolled: unknown[] = [];
let resultBox = { top: 0, bottom: 100, height: 100, width: 200 };
let reduced = false;

beforeEach(() => {
  scrolled = [];
  resultBox = { top: 300, bottom: 420, height: 120, width: 200 }; // 40 px below the fold
  reduced = false;
  Element.prototype.scrollIntoView = vi.fn((arg?: unknown) => { scrolled.push(arg); });
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const box = this.getAttribute("data-role") === "result" ? resultBox : { top: 0, bottom: 380, height: 380, width: 360 };
    return { ...box, left: 0, right: box.width, x: 0, y: box.top, toJSON: () => ({}) } as DOMRect;
  };
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get: () => 900 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 380 });
  window.matchMedia = ((q: string) => ({ matches: reduced && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(() => vi.restoreAllMocks());

function Win({ result, busy }: { result: unknown; busy: boolean }) {
  const reveal = useRevealAfterRun(result, busy);
  return (
    <div style={{ overflowY: "auto" }}>
      <button onClick={reveal.arm}>run</button>
      {result != null && <div ref={reveal.ref} data-role="result" />}
    </div>
  );
}
const click = (c: HTMLElement) => act(() => { c.querySelector("button")!.click(); });

describe("useRevealAfterRun", () => {
  it("scrolls a result that is below the fold into view after the user's own run", () => {
    const { container, rerender } = render(<Win result={null} busy={false} />);
    click(container);
    rerender(<Win result={null} busy />);
    rerender(<Win result={{ n: 1 }} busy={false} />);
    expect(scrolled).toEqual([{ block: "nearest", behavior: "smooth" }]);
  });

  it("is instant under prefers-reduced-motion", () => {
    reduced = true;
    const { container, rerender } = render(<Win result={null} busy={false} />);
    click(container);
    rerender(<Win result={{ n: 1 }} busy={false} />);
    expect(scrolled).toEqual([{ block: "nearest", behavior: "auto" }]);
  });

  it("does nothing for a result that arrives without a click (a reopen, a typed change)", () => {
    const { rerender } = render(<Win result={null} busy={false} />);
    rerender(<Win result={{ n: 1 }} busy={false} />);
    expect(scrolled).toEqual([]);
  });

  it("does nothing when the result is already wholly in view", () => {
    resultBox = { top: 100, bottom: 200, height: 100, width: 200 };
    const { container, rerender } = render(<Win result={null} busy={false} />);
    click(container);
    rerender(<Win result={{ n: 1 }} busy={false} />);
    expect(scrolled).toEqual([]);
  });

  it("disarms when the run ends without a new result, so a later restore does not scroll", () => {
    const first = { n: 1 };
    const { container, rerender } = render(<Win result={first} busy={false} />);
    click(container);
    rerender(<Win result={first} busy />);
    rerender(<Win result={first} busy={false} />); // an error: same result
    rerender(<Win result={{ n: 2 }} busy={false} />); // restored later, not by a click
    expect(scrolled).toEqual([]);
  });

  it("starts a tall result at its top", () => {
    resultBox = { top: 300, bottom: 900, height: 600, width: 200 };
    const { container, rerender } = render(<Win result={null} busy={false} />);
    click(container);
    rerender(<Win result={{ n: 1 }} busy={false} />);
    expect(scrolled).toEqual([{ block: "start", behavior: "smooth" }]);
  });
});
