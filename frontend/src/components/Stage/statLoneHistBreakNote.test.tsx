// A lone histogram WITH A FIT refuses a saved Y break in the export (422 "not a histogram with a fit"; a lone histogram with no fit breaks since stat-plots3). The Stat Stage must
// say the same on screen, from the SAME predicate (`breaksApply`) with the SAME input (the drawn series count), instead of
// ignoring the break with no reason. Driven through the rendered controls, and compared with the canvas stamp.

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useApp } from "../../store/useApp";
import StatDist3Controls from "./StatDist3Controls";
import { withValueBreaks } from "./statBreakStamp";
import type { StatDrawData } from "./statRender";
import type { StatStageState } from "./useStatStageTypes";

const BREAKS = [[3, 8]];
const lone = { mode: "histogram", edges: [0, 1, 2], counts: [1, 2], density: false, valueLabel: "v" } as unknown as StatDrawData;
const two = { ...lone, series: [{ label: "a", counts: [1, 2] }, { label: "b", counts: [2, 1] }] } as unknown as StatDrawData;
const SINGLE = /distribution fit/;
const fitted = { ...lone, density: true, fit: { x: [0, 1], pdf: [1, 1], dist: "norm" } } as unknown as StatDrawData;

function state(draw: StatDrawData | null, over: Partial<StatStageState> = {}): StatStageState {
  return {
    mode: "histogram", facetCol: null, draw, columns: [], valueCol: 0, setValueCol: vi.fn(), histCols: [], setHistCols: vi.fn(),
    dist2: { histStack: false, histSplit: false, histPercent: false }, setDist2: vi.fn(), categoricalCols: [], groupCol: null, setGroupCol: vi.fn(),
    rug: undefined, fit: null, ...over,
  } as unknown as StatStageState;
}

beforeEach(() => {
  useApp.setState((s) => ({ yFmt: { ...s.yFmt, breaks: BREAKS as never } }));
});

describe("a lone histogram under a saved Y break", () => {
  it("says why the break is not drawn when it has a fit, and the stamp draws none", () => {
    render(<StatDist3Controls st={state(fitted, { fit: "norm" })} />);
    expect(screen.getByRole("note")).toHaveTextContent(SINGLE);
    expect(withValueBreaks(fitted, BREAKS)).not.toHaveProperty("yBreaks");
  });

  it("says nothing without a fit: the stamp draws the break", () => {
    const { container } = render(<StatDist3Controls st={state(lone)} />);
    expect(container.querySelector('[role="note"]')).toBeNull();
    expect(withValueBreaks(lone, BREAKS)).toHaveProperty("yBreaks", BREAKS);
  });

  it("says nothing once the histogram has two series (the stamp draws the break)", () => {
    const { container } = render(<StatDist3Controls st={state(two)} />);
    expect(container.querySelector('[role="note"]')).toBeNull();
    expect(withValueBreaks(two, BREAKS)).toHaveProperty("yBreaks", BREAKS);
  });

  it("says nothing before the draw exists, nor without a saved break", () => {
    expect(render(<StatDist3Controls st={state(null)} />).container.querySelector('[role="note"]')).toBeNull();
    useApp.setState((s) => ({ yFmt: { ...s.yFmt, breaks: undefined } }));
    expect(render(<StatDist3Controls st={state(lone)} />).container.querySelector('[role="note"]')).toBeNull();
  });

  it("a facet grid still gives its own reason, and a split with one level counts as a lone histogram", () => {
    render(<StatDist3Controls st={state(lone, { facetCol: 1 })} />);
    expect(screen.getByRole("note")).toHaveTextContent(/facet grid/);
    const oneLevel = { ...lone, series: [{ label: "a", counts: [1, 2] }] } as unknown as StatDrawData;
    expect(withValueBreaks(oneLevel, BREAKS)).toHaveProperty("yBreaks", BREAKS); // no fit: it breaks
  });
});
