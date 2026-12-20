// lib/plotview — the PlotView model + snapshot/hydrate facade helpers
// (MULTI_PLOT_PLAN item 2). The round-trip identity test is the risk
// mitigation the plan calls out explicitly ("facade double-truth").

import { describe, expect, it } from "vitest";

import type { PlotPayload } from "./plotdata";
import type { FrozenPlotBundle } from "./plotsnapshot";
import { buildOpts } from "./uplotOpts";
import {
  cascadeGeometry,
  cascadeLayout,
  cycleAxisScale,
  cycleWindow,
  dedupeWindowTitle,
  defaultPlotView,
  displayedWindowTitle,
  dropGeometry,
  hydrateView,
  isAxisScale,
  nearestLegendCorner,
  nextLinkGroup,
  nextPlotBg,
  scaleFromLog,
  snapshotView,
  tileLayout,
  zOrderIds,
  type PlotBg,
  type PlotView,
  type PlotWindow,
} from "./plotview";
import { sanitizePlotView } from "./plotviewRead";
import { sanitizePlotWindows } from "./plotWindowsSanitize";

describe("defaultPlotView", () => {
  it("matches the store's own initial singleton-field values", () => {
    const v = defaultPlotView();
    expect(v.xKey).toBeNull();
    expect(v.yKeys).toBeNull();
    expect(v.seriesStyles).toEqual({});
    expect(v.hiddenChannels).toEqual([]);
    expect(v.legendPos).toBe("auto"); // plot audit round 2: least-crowded corner
    expect(v.legendXY).toBeNull();
    expect(v.plotTemplate).toBe("screen");
    expect(v.waterfall).toBe(0);
    expect(v.xScale).toBe("linear");
    expect(v.yScale).toBe("linear");
    expect(v.y2Scale).toBeNull();
    expect(v.y2Fmt).toBeNull();
    expect(v.panelFit).toBe("frames");
    // A new plot is BOXED on all four sides by default (owner call,
    // 2026-09-08). Pinned here because the flag lives in two places that
    // must not drift: this fallback and the store's initial state.
    expect(v.showAxisBox).toBe(true);
  });
});

describe("sanitizeView — y2Fmt (independent Y2 tick format)", () => {
  it("defaults an absent (pre-y2Fmt) view's y2Fmt to null (inherit yFmt)", () => {
    const out = sanitizePlotWindows([win({ view: legacyView() as PlotView })], new Set(["d1"]));
    expect(out[0].view.y2Fmt).toBeNull();
  });

  it("round-trips a valid y2Fmt", () => {
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), y2Fmt: { mode: "sci", digits: 1 } } })],
      new Set(["d1"]),
    );
    expect(out[0].view.y2Fmt).toEqual({ mode: "sci", digits: 1 });
  });

  it("falls back to null for a malformed y2Fmt", () => {
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), y2Fmt: "sci" } as unknown as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.y2Fmt).toBeNull();
  });
});

describe("sanitizeView panelFit (#54)", () => {
  it("defaults an absent (pre-#54) panelFit to frames, round-trips a valid one, rejects garbage", () => {
    const missing = sanitizePlotWindows([win({ view: legacyView() as PlotView })], new Set(["d1"]));
    expect(missing[0].view.panelFit).toBe("frames");
    const valid = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), panelFit: "window" } })],
      new Set(["d1"]),
    );
    expect(valid[0].view.panelFit).toBe("window");
    const garbage = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), panelFit: "zoomy" } as unknown as PlotView })],
      new Set(["d1"]),
    );
    expect(garbage[0].view.panelFit).toBe("frames");
  });

  it("defaults an absent pageSetup to null and round-trips a valid one (clamped)", () => {
    expect(sanitizePlotWindows([win({ view: legacyView() as PlotView })], new Set(["d1"]))[0].view.pageSetup)
      .toBeNull();
    const page = { width: 6, height: 4, unit: "in" as const, margins: { left: 0.5, right: 0.5, top: 0.5, bottom: 0.5 }, aspectDerived: true };
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), pageSetup: page } })],
      new Set(["d1"]),
    );
    expect(out[0].view.pageSetup).toEqual(page);
  });
});

// FIGURE_AUTHORING_WORKFLOW_PLAN F4.4: facetKey is a bindings-owned PlotView
// field (mirrors groupKey's own wiring) so a facet-by-column arrangement
// survives save/reopen. The sanitizer must degrade a malformed/malicious
// persisted value to null rather than trust it (same discipline every other
// PlotView field here gets), never throw.
describe("sanitizeView — facetKey (F4.4)", () => {
  it("defaults an absent (pre-F4.4) facetKey to null", () => {
    const out = sanitizePlotWindows([win({ view: legacyView() as PlotView })], new Set(["d1"]));
    expect(out[0].view.facetKey).toBeNull();
  });

  it("round-trips a valid facetKey", () => {
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), facetKey: 2 } })],
      new Set(["d1"]),
    );
    expect(out[0].view.facetKey).toBe(2);
  });

  it("falls back to null for a malformed facetKey (string, NaN, object)", () => {
    for (const bogus of ["2", NaN, { at: 2 }, [2]]) {
      const out = sanitizePlotWindows(
        [win({ view: { ...defaultPlotView(), facetKey: bogus } as unknown as PlotView })],
        new Set(["d1"]),
      );
      expect(out[0].view.facetKey).toBeNull();
    }
  });
});

describe("scaleFromLog / isAxisScale / cycleAxisScale (MAIN #12)", () => {
  it("scaleFromLog maps the old boolean flags 1:1", () => {
    expect(scaleFromLog(true)).toBe("log");
    expect(scaleFromLog(false)).toBe("linear");
  });

  it("isAxisScale accepts only the three valid tokens", () => {
    expect(isAxisScale("linear")).toBe(true);
    expect(isAxisScale("log")).toBe(true);
    expect(isAxisScale("reciprocal")).toBe(true);
    expect(isAxisScale("Log")).toBe(false);
    expect(isAxisScale(true)).toBe(false);
    expect(isAxisScale(null)).toBe(false);
    expect(isAxisScale(undefined)).toBe(false);
  });

  it("cycleAxisScale advances linear -> log -> reciprocal -> linear", () => {
    expect(cycleAxisScale("linear")).toBe("log");
    expect(cycleAxisScale("log")).toBe("reciprocal");
    expect(cycleAxisScale("reciprocal")).toBe("linear");
  });
});

/** A pre-#12 persisted view: has the OLD xLog/yLog/y2Log boolean fields and
 *  NONE of the new xScale/yScale/y2Scale ones (a REAL old `.dwk` — unlike
 *  spreading `defaultPlotView()`, which now carries the new fields and would
 *  make "new field present" true even for a legacy fixture). */
function legacyView(over: Record<string, unknown> = {}): unknown {
  const v = { ...defaultPlotView(), ...over } as Record<string, unknown>;
  delete v.xScale;
  delete v.yScale;
  delete v.y2Scale;
  return v;
}

describe("sanitizeView back-compat (MAIN #12 — old .dwk boolean -> new scale enum)", () => {
  it("a pre-#12 view (xLog/yLog/y2Log booleans, no scale fields) migrates to the enum", () => {
    const out = sanitizePlotWindows(
      [win({ view: legacyView({ xLog: true, yLog: false, y2Log: true }) as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.xScale).toBe("log");
    expect(out[0].view.yScale).toBe("linear");
    expect(out[0].view.y2Scale).toBe("log");
  });

  it("y2Log: null (legacy 'inherit yLog') migrates to y2Scale: null", () => {
    const out = sanitizePlotWindows(
      [win({ view: legacyView({ y2Log: null }) as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.y2Scale).toBeNull();
  });

  it("a post-#12 view (scale fields present) round-trips the enum directly, ignoring any stray legacy field", () => {
    const out = sanitizePlotWindows(
      [
        win({
          view: {
            ...defaultPlotView(),
            xScale: "reciprocal",
            yScale: "log",
            y2Scale: "reciprocal",
            // A stray legacy field (e.g. hand-edited file) must never override
            // a present, valid new field.
            xLog: false,
          } as unknown as PlotView,
        }),
      ],
      new Set(["d1"]),
    );
    expect(out[0].view.xScale).toBe("reciprocal");
    expect(out[0].view.yScale).toBe("log");
    expect(out[0].view.y2Scale).toBe("reciprocal");
  });

  it("an invalid scale string falls back to the default, same as any other malformed field", () => {
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), xScale: "sqrt" } as unknown as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.xScale).toBe("linear");
  });
});

describe("sanitizeView — axisLabelOffsets (draggable axis titles)", () => {
  it("round-trips valid per-axis px offsets, dropping malformed / clamping wild ones", () => {
    const out = sanitizePlotWindows(
      [
        win({
          view: {
            ...defaultPlotView(),
            axisLabelOffsets: { x: [-12, 4], y: [3000, -5], y2: [1, 2], z: [9, 9] },
          } as unknown as PlotView,
        }),
      ],
      new Set(["d1"]),
    );
    // valid axes kept; y clamped to the ±2000 px cap; bogus "z" key dropped.
    expect(out[0].view.axisLabelOffsets).toEqual({ x: [-12, 4], y: [2000, -5], y2: [1, 2] });
  });

  it("defaults to empty for a missing/malformed value", () => {
    for (const bad of [undefined, null, "x", { x: [1] }, { y: [1, "z"] }]) {
      const out = sanitizePlotWindows(
        [win({ view: { ...defaultPlotView(), axisLabelOffsets: bad } as unknown as PlotView })],
        new Set(["d1"]),
      );
      expect(out[0].view.axisLabelOffsets).toEqual({});
    }
  });
});

describe("sanitizeView — axisLabelStyles (Format menu)", () => {
  it("round-trips valid styles, clamping size to 6..96 and dropping bogus keys", () => {
    const out = sanitizePlotWindows(
      [
        win({
          view: {
            ...defaultPlotView(),
            axisLabelStyles: { y: { size: 200, italic: true }, x: { bold: true, size: 4 }, z: { size: 12 } },
          } as unknown as PlotView,
        }),
      ],
      new Set(["d1"]),
    );
    expect(out[0].view.axisLabelStyles).toEqual({ y: { size: 96, italic: true }, x: { size: 6, bold: true } });
  });

  it("defaults to empty for a missing/malformed value", () => {
    for (const bad of [undefined, null, "x", { y: 5 }, { y: { size: "big" } }]) {
      const out = sanitizePlotWindows(
        [win({ view: { ...defaultPlotView(), axisLabelStyles: bad } as unknown as PlotView })],
        new Set(["d1"]),
      );
      expect(out[0].view.axisLabelStyles).toEqual({});
    }
  });
});

describe("sanitizeView — legendXY (MAIN #18 — free legend position)", () => {
  it("round-trips a valid [fx, fy] pair", () => {
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), legendXY: [0.2, 0.8] } as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.legendXY).toEqual([0.2, 0.8]);
  });

  it("clamps out-of-range fractions to [0, 1]", () => {
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), legendXY: [-0.5, 1.5] } as unknown as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.legendXY).toEqual([0, 1]);
  });

  it("falls back to null for a malformed value (not a 2-tuple of finite numbers)", () => {
    for (const bad of [null, "ne", [0.5], [0.5, "x"], [0.5, NaN]]) {
      const out = sanitizePlotWindows(
        [win({ view: { ...defaultPlotView(), legendXY: bad } as unknown as PlotView })],
        new Set(["d1"]),
      );
      expect(out[0].view.legendXY).toBeNull();
    }
  });
});

describe("sanitizeView — legendFrameXY (decode #52 — frame anchor)", () => {
  it("defaults to null so a non-Origin view behaves exactly as before", () => {
    expect(defaultPlotView().legendFrameXY).toBeNull();
  });

  it("round-trips a frame-anchor fraction through a persisted .dwk view", () => {
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), legendFrameXY: [0.2, 0.8] } as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.legendFrameXY).toEqual([0.2, 0.8]);
  });

  it("clamps / nulls malformed persisted values like legendXY", () => {
    const clamped = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), legendFrameXY: [-0.5, 1.5] } as unknown as PlotView })],
      new Set(["d1"]),
    );
    expect(clamped[0].view.legendFrameXY).toEqual([0, 1]);
    for (const bad of [null, "sw", [0.5], [0.5, NaN]]) {
      const out = sanitizePlotWindows(
        [win({ view: { ...defaultPlotView(), legendFrameXY: bad } as unknown as PlotView })],
        new Set(["d1"]),
      );
      expect(out[0].view.legendFrameXY).toBeNull();
    }
  });
});

describe("sanitizeView — legendSize", () => {
  it("round-trips valid dimensions and clamps unsafe persisted sizes", () => {
    const valid = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), legendSize: [240, 120] } })], new Set(["d1"]),
    );
    expect(valid[0].view.legendSize).toEqual([240, 120]);
    const clamped = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), legendSize: [1, 9000] } })], new Set(["d1"]),
    );
    expect(clamped[0].view.legendSize).toEqual([96, 2000]);
  });

  it("falls back to content sizing for malformed dimensions", () => {
    for (const bad of [null, [100], [100, "80"], [100, Number.NaN]]) {
      const out = sanitizePlotWindows(
        [win({ view: { ...defaultPlotView(), legendSize: bad } as unknown as PlotView })],
        new Set(["d1"]),
      );
      expect(out[0].view.legendSize).toBeNull();
    }
  });
});

describe("sanitizeView — legendStatic / legendTitle (decode #52)", () => {
  it("defaults OFF so a non-Origin view behaves exactly as before", () => {
    const v = defaultPlotView();
    expect(v.legendStatic).toBe(false);
    expect(v.legendTitle).toBeNull();
  });

  it("round-trips the static flag + title through a persisted .dwk view", () => {
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), legendStatic: true, legendTitle: "Nb/Au" } as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.legendStatic).toBe(true);
    expect(out[0].view.legendTitle).toBe("Nb/Au");
  });

  it("coerces malformed persisted values to the safe defaults", () => {
    const out = sanitizePlotWindows(
      [win({
        view: { ...defaultPlotView(), legendStatic: "yes", legendTitle: 42 } as unknown as PlotView,
      })],
      new Set(["d1"]),
    );
    expect(out[0].view.legendStatic).toBe(false); // non-bool -> default false
    expect(out[0].view.legendTitle).toBeNull(); // non-string -> null
  });
});

describe("sanitizeView — annotations (MAIN #21 — page/data anchor)", () => {
  it("round-trips a data-anchored annotation (anchor absent) unchanged", () => {
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), annotations: [{ id: "a1", x: 5, y: -3, text: "Tc" }] } as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.annotations).toEqual([{ id: "a1", x: 5, y: -3, text: "Tc" }]);
  });

  it("round-trips a valid page-anchored annotation's fraction coords and size/axis", () => {
    const out = sanitizePlotWindows(
      [
        win({
          view: {
            ...defaultPlotView(),
            annotations: [{ id: "a1", x: 0.25, y: 0.75, text: "field", anchor: "page", size: 24, axis: 1 }],
          } as PlotView,
        }),
      ],
      new Set(["d1"]),
    );
    expect(out[0].view.annotations).toEqual([
      { id: "a1", x: 0.25, y: 0.75, text: "field", anchor: "page", size: 24, axis: 1 },
    ]);
  });

  it("clamps a page annotation's out-of-range fraction into [0, 1] rather than dropping it", () => {
    const out = sanitizePlotWindows(
      [
        win({
          view: {
            ...defaultPlotView(),
            annotations: [{ id: "a1", x: -0.5, y: 1.5, text: "field", anchor: "page" }],
          } as unknown as PlotView,
        }),
      ],
      new Set(["d1"]),
    );
    expect(out[0].view.annotations).toEqual([{ id: "a1", x: 0, y: 1, text: "field", anchor: "page" }]);
  });

  it("never clamps a DATA-anchored annotation's coords (only page fractions are clamped)", () => {
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), annotations: [{ id: "a1", x: -500, y: 2000, text: "Tc" }] } as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.annotations).toEqual([{ id: "a1", x: -500, y: 2000, text: "Tc" }]);
  });

  it("falls back to anchor absent (data) for an unrecognized anchor value", () => {
    const out = sanitizePlotWindows(
      [
        win({
          view: {
            ...defaultPlotView(),
            annotations: [{ id: "a1", x: 5, y: 5, text: "bad", anchor: "screen" }],
          } as unknown as PlotView,
        }),
      ],
      new Set(["d1"]),
    );
    expect(out[0].view.annotations).toEqual([{ id: "a1", x: 5, y: 5, text: "bad" }]);
  });

  it("drops an entry missing a finite x/y or a string id, keeping the rest", () => {
    const out = sanitizePlotWindows(
      [
        win({
          view: {
            ...defaultPlotView(),
            annotations: [
              { id: "a1", x: 1, y: 2, text: "keep" },
              { id: "a2", x: Number.NaN, y: 2, text: "drop-nan" },
              { x: 1, y: 2, text: "drop-no-id" },
              "not-an-object",
            ],
          } as unknown as PlotView,
        }),
      ],
      new Set(["d1"]),
    );
    expect(out[0].view.annotations).toEqual([{ id: "a1", x: 1, y: 2, text: "keep" }]);
  });

  it("falls back to an empty array for a non-array annotations field", () => {
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), annotations: "nope" } as unknown as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.annotations).toEqual([]);
  });

  it("round-trips a `frame` (MAIN #27 text box) unchanged", () => {
    const ann = { id: "a1", x: 1, y: 2, text: "box", frame: { fill: "#fff", stroke: "#000", opacity: 0.5, pad: 6 } };
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), annotations: [ann] } as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.annotations).toEqual([ann]);
  });

  it("clamps a frame's opacity/pad and drops non-string colors", () => {
    const ann = {
      id: "a1",
      x: 1,
      y: 2,
      text: "box",
      frame: { fill: 5, stroke: "#000", opacity: 3, pad: -9 },
    };
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), annotations: [ann] } as unknown as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.annotations).toEqual([
      { id: "a1", x: 1, y: 2, text: "box", frame: { stroke: "#000", opacity: 1, pad: 0 } },
    ]);
  });

  it("no frame key at all -> no frame field (pre-#27 back-compat)", () => {
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), annotations: [{ id: "a1", x: 1, y: 2, text: "plain" }] } as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.annotations[0]).not.toHaveProperty("frame");
  });
});

describe("sanitizeView — reference-line identity", () => {
  it("keeps bounded scientific labels, drops malformed lines, and re-keys collisions", () => {
    const lines = [
      { id: "r1", axis: "x", value: 28.4, label: "(1 1 0)", groupId: "phase-1", groupLabel: "Phase reflections" },
      { id: "r2", axis: "x", value: 35.2, label: "x".repeat(300), groupId: "g".repeat(160), groupLabel: "p".repeat(300) },
      { id: "r1", axis: "y", value: 2 },
      { id: "bad-axis", axis: "q", value: 2 },
      { id: "bad-value", axis: "x", value: "z" },
      { axis: "x", value: 2 },
      null,
    ];
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), refLines: lines } as unknown as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.refLines).toEqual([
      { id: "r1", axis: "x", value: 28.4, label: "(1 1 0)", groupId: "phase-1", groupLabel: "Phase reflections" },
      { id: "r2", axis: "x", value: 35.2, label: "x".repeat(256), groupId: "g".repeat(128), groupLabel: "p".repeat(256) },
      { id: "r1~2", axis: "y", value: 2 },
    ]);
  });
});

describe("sanitizeView — shapes (MAIN #27 drawn shapes)", () => {
  it("round-trips a data-anchored shape unchanged", () => {
    const shape = { id: "s1", kind: "arrow" as const, x1: 1, y1: 2, x2: 3, y2: 4 };
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), shapes: [shape] } as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.shapes).toEqual([shape]);
  });

  it("round-trips a page-anchored shape's fraction coords + style fields", () => {
    const shape = {
      id: "s1",
      kind: "rect" as const,
      x1: 0.1,
      y1: 0.2,
      x2: 0.5,
      y2: 0.6,
      anchor: "page" as const,
      stroke: "#ff0000",
      fill: "#00ff00",
      opacity: 0.4,
      width: 2,
      dash: true,
    };
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), shapes: [shape] } as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.shapes).toEqual([shape]);
  });

  it("clamps a page shape's out-of-range fractions into [0, 1]", () => {
    const shape = { id: "s1", kind: "ellipse" as const, x1: -0.5, y1: 1.5, x2: 2, y2: -3, anchor: "page" as const };
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), shapes: [shape] } as unknown as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.shapes).toEqual([
      { id: "s1", kind: "ellipse", x1: 0, y1: 1, x2: 1, y2: 0, anchor: "page" },
    ]);
  });

  it("never clamps a DATA-anchored shape's coords", () => {
    const shape = { id: "s1", kind: "line" as const, x1: -500, y1: 2000, x2: 1e6, y2: -1e6 };
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), shapes: [shape] } as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.shapes).toEqual([shape]);
  });

  it("drops an entry with an unknown kind, missing id, or a non-finite coordinate", () => {
    const shapes = [
      { id: "s1", kind: "arrow", x1: 1, y1: 2, x2: 3, y2: 4 },
      { id: "s2", kind: "triangle", x1: 1, y1: 2, x2: 3, y2: 4 },
      { kind: "line", x1: 1, y1: 2, x2: 3, y2: 4 },
      { id: "s3", kind: "line", x1: Number.NaN, y1: 2, x2: 3, y2: 4 },
      "not-an-object",
    ];
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), shapes } as unknown as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.shapes).toEqual([{ id: "s1", kind: "arrow", x1: 1, y1: 2, x2: 3, y2: 4 }]);
  });

  it("floors width at a hairline (0.5) rather than allowing an invisible/unclickable stroke", () => {
    const shape = { id: "s1", kind: "line" as const, x1: 0, y1: 0, x2: 1, y2: 1, width: 0 };
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), shapes: [shape] } as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.shapes[0].width).toBe(0.5);
  });

  it("falls back to an empty array for a non-array shapes field", () => {
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), shapes: "nope" } as unknown as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.shapes).toEqual([]);
  });
});

describe("sanitizeView — regionShades (F2.3j region-shade editing)", () => {
  it("round-trips a valid shade unchanged", () => {
    const shade = { id: "sh1", x1: 0, y1: 1, x2: 2, y2: 3, fill: "#336699" };
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), regionShades: [shade] } as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.regionShades).toEqual([shade]);
  });

  it("round-trips an explicit axis: 1 (secondary-Y shade)", () => {
    const shade = { id: "sh1", x1: 0, y1: 1, x2: 2, y2: 3, fill: "#336699", axis: 1 as const };
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), regionShades: [shade] } as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.regionShades).toEqual([shade]);
  });

  it("never clamps a shade's coordinates — region shades have no page-anchor variant", () => {
    const shade = { id: "sh1", x1: -500, y1: 2000, x2: 1e6, y2: -1e6, fill: "#000000" };
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), regionShades: [shade] } as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.regionShades).toEqual([shade]);
  });

  it("drops an entry with a missing id/fill, a non-finite coordinate, or a bad axis value", () => {
    const shades = [
      { id: "ok", x1: 0, y1: 0, x2: 1, y2: 1, fill: "#112233" },
      { x1: 0, y1: 0, x2: 1, y2: 1, fill: "#112233" }, // missing id
      { id: "s2", x1: 0, y1: 0, x2: 1, y2: 1 }, // missing fill
      { id: "s3", x1: Number.NaN, y1: 0, x2: 1, y2: 1, fill: "#112233" },
      "not-an-object",
    ];
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), regionShades: shades } as unknown as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.regionShades).toEqual([{ id: "ok", x1: 0, y1: 0, x2: 1, y2: 1, fill: "#112233" }]);
  });

  it("drops an unrecognized axis value rather than trusting it verbatim", () => {
    const shade = { id: "sh1", x1: 0, y1: 0, x2: 1, y2: 1, fill: "#112233", axis: 7 };
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), regionShades: [shade] } as unknown as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.regionShades).toEqual([{ id: "sh1", x1: 0, y1: 0, x2: 1, y2: 1, fill: "#112233" }]);
  });

  it("falls back to an empty array for a non-array regionShades field", () => {
    const out = sanitizePlotWindows(
      [win({ view: { ...defaultPlotView(), regionShades: "nope" } as unknown as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view.regionShades).toEqual([]);
  });
});

describe("nearestLegendCorner (MAIN #18 — double-click-to-reset)", () => {
  it("picks the corner matching each quadrant", () => {
    expect(nearestLegendCorner(0.9, 0.1)).toBe("ne");
    expect(nearestLegendCorner(0.1, 0.1)).toBe("nw");
    expect(nearestLegendCorner(0.9, 0.9)).toBe("se");
    expect(nearestLegendCorner(0.1, 0.9)).toBe("sw");
  });

  it("resolves dead-center to a deterministic corner", () => {
    expect(nearestLegendCorner(0.5, 0.5)).toBe("ne");
  });
});

describe("snapshotView / hydrateView round-trip", () => {
  it("hydrate(snapshot(view)) is identical to the original view", () => {
    const view: PlotView = {
      ...defaultPlotView(),
      xKey: 2,
      yKeys: [0, 1],
      plotTitle: "M vs H",
      seriesStyles: { 0: { color: "#fff", step: "mid" } },
      refLines: [{ id: "r1", axis: "y", value: 1.5 }] as PlotView["refLines"],
    };
    expect(hydrateView(snapshotView(view))).toEqual(view);
  });

  it("snapshot picks ONLY the PlotView fields off a larger superset object", () => {
    const superset = { ...defaultPlotView(), plotTool: "zoom", qfitRoi: [1, 2], activeId: "d1" };
    const snap = snapshotView(superset as unknown as PlotView);
    expect(snap).toEqual(defaultPlotView());
    expect(Object.keys(snap)).not.toContain("plotTool");
    expect(Object.keys(snap)).not.toContain("activeId");
  });

  it("hydrateView returns a fresh copy, not the same reference", () => {
    const view = defaultPlotView();
    const hydrated = hydrateView(view);
    expect(hydrated).toEqual(view);
    expect(hydrated).not.toBe(view);
  });
});

describe("cascadeGeometry", () => {
  it("offsets successive windows so they don't stack exactly on top of one another", () => {
    const g0 = cascadeGeometry(0);
    const g1 = cascadeGeometry(1);
    expect(g1.x).toBeGreaterThan(g0.x);
    expect(g1.y).toBeGreaterThan(g0.y);
    expect(g0.w).toBe(g1.w);
    expect(g0.h).toBe(g1.h);
  });

  it("never returns a negative offset for a negative index", () => {
    const g = cascadeGeometry(-5);
    expect(g.x).toBeGreaterThanOrEqual(0);
    expect(g.y).toBeGreaterThanOrEqual(0);
  });
});

describe("cycleWindow (item 5 — Focus Next/Previous)", () => {
  const ids = ["a", "b", "c"];

  it("cycles forward and wraps past the end", () => {
    expect(cycleWindow(ids, "a", 1)).toBe("b");
    expect(cycleWindow(ids, "c", 1)).toBe("a");
  });

  it("cycles backward and wraps past the start", () => {
    expect(cycleWindow(ids, "b", -1)).toBe("a");
    expect(cycleWindow(ids, "a", -1)).toBe("c");
  });

  it("returns null with fewer than 2 windows, a null current id, or an unknown current id", () => {
    expect(cycleWindow(["a"], "a", 1)).toBeNull();
    expect(cycleWindow([], null, 1)).toBeNull();
    expect(cycleWindow(ids, null, 1)).toBeNull();
    expect(cycleWindow(ids, "ghost", 1)).toBeNull();
  });
});

function win(over: Partial<PlotWindow> = {}): PlotWindow {
  return {
    id: "win-1",
    kind: "plot",
    title: "",
    datasetId: "d1",
    geometry: { x: 10, y: 10, w: 480, h: 360 },
    z: 0,
    winState: "normal",
    view: defaultPlotView(),
    bg: "theme",
    linkGroup: null,
    pinned: false,
    ...over,
  };
}

describe("sanitizePlotWindows", () => {
  it("round-trips a valid window and clamps a dead dataset ref to null", () => {
    const out = sanitizePlotWindows(
      [win(), win({ id: "win-2", datasetId: "gone" })],
      new Set(["d1"]),
    );
    expect(out).toHaveLength(2);
    expect(out[0].datasetId).toBe("d1");
    expect(out[1].datasetId).toBeNull();
  });

  it("drops malformed entries without throwing", () => {
    // "worksheet" became a REAL kind with item 17, so the unknown-kind probe
    // here uses a genuinely-invalid value.
    const out = sanitizePlotWindows(
      [win(), { id: "bad" }, null, "nope", { kind: "notebook", id: "w3" }],
      new Set(["d1"]),
    );
    expect(out).toHaveLength(1);
  });

  it("clamps non-finite/negative geometry to sane defaults", () => {
    const out = sanitizePlotWindows(
      [win({ geometry: { x: NaN, y: -5, w: -10, h: 0 } as PlotWindow["geometry"] })],
      new Set(["d1"]),
    );
    expect(out[0].geometry.x).toBe(0);
    expect(out[0].geometry.y).toBe(-5); // y has no positivity requirement, only finiteness
    expect(out[0].geometry.w).toBeGreaterThan(0);
    expect(out[0].geometry.h).toBeGreaterThan(0);
  });

  it("falls back to a default view for a malformed `view` field", () => {
    const out = sanitizePlotWindows([win({ view: { bogus: true } as unknown as PlotView })], new Set(["d1"]));
    expect(out[0].view).toEqual(defaultPlotView());
  });

  it("falls back to winState 'normal' for an invalid value and returns [] for non-array input", () => {
    expect(sanitizePlotWindows([win({ winState: "floating" as PlotWindow["winState"] })], new Set(["d1"]))[0].winState).toBe(
      "normal",
    );
    expect(sanitizePlotWindows(null, new Set())).toEqual([]);
    expect(sanitizePlotWindows(undefined, new Set())).toEqual([]);
  });

  it("round-trips a valid linkGroup and clamps a missing/malformed one to null (item 13)", () => {
    const out = sanitizePlotWindows(
      [
        win({ id: "a", linkGroup: 2 }),
        win({ id: "b", linkGroup: null }),
        { ...win({ id: "c" }), linkGroup: undefined },
        win({ id: "d", linkGroup: 1.5 as unknown as number }),
        win({ id: "e", linkGroup: 0 as unknown as number }),
        win({ id: "f", linkGroup: "1" as unknown as number }),
        win({ id: "g", linkGroup: 7 }), // beyond MAX_LINK_GROUP — a hand-edited .dwk
      ],
      new Set(["d1"]),
    );
    expect(out.map((w) => w.linkGroup)).toEqual([2, null, null, null, null, null, null]);
  });

  it("forces linkGroup to null on non-plot kinds — only plot windows can sync", () => {
    const out = sanitizePlotWindows(
      [
        win({ id: "wk", kind: "worksheet", linkGroup: 2 }),
        win({ id: "mp", kind: "map", linkGroup: 1 }),
      ],
      new Set(["d1"]),
    );
    expect(out.map((w) => w.linkGroup)).toEqual([null, null]);
  });

  it("round-trips the pin flag and falls back to false for a missing/invalid value (item 14)", () => {
    const out = sanitizePlotWindows(
      [
        win({ id: "a", pinned: true }),
        win({ id: "b", pinned: false }),
        win({ id: "c", pinned: "yes" as unknown as boolean }),
        { ...win({ id: "d" }), pinned: undefined },
      ],
      new Set(["d1"]),
    );
    expect(out.map((w) => w.pinned)).toEqual([true, false, false, false]);
  });

  it("round-trips a valid bg override and falls back to 'theme' for a missing/invalid value (item 18)", () => {
    const out = sanitizePlotWindows(
      [
        win({ id: "a", bg: "light" }),
        win({ id: "b", bg: "dark" }),
        win({ id: "c", bg: "sepia" as PlotBg }),
        { ...win({ id: "d" }), bg: undefined },
      ],
      new Set(["d1"]),
    );
    expect(out[0].bg).toBe("light");
    expect(out[1].bg).toBe("dark");
    expect(out[2].bg).toBe("theme");
    expect(out[3].bg).toBe("theme");
  });
});

describe("sanitizePlotWindows — snapshot windows (item 11)", () => {
  const bundle = (): FrozenPlotBundle => ({
    payload: {
      data: [
        [0, 1],
        [5, 6],
      ] as FrozenPlotBundle["payload"]["data"],
      series: [{ label: "m", unit: "emu" }],
      xLabel: "x",
      xUnit: "",
    },
    styleList: null,
    labelList: null,
    errorBars: [[1, [0.1, null]]],
    plotted: [0],
    colorByColumns: [],
    hidden: null,
  });

  it("round-trips a valid snapshot window — kind + frozen bundle survive; datasetId is forced null", () => {
    const out = sanitizePlotWindows(
      [win({ id: "s1", kind: "snapshot", snapshot: bundle(), datasetId: "d1" })],
      new Set(["d1"]),
    );
    expect(out).toHaveLength(1);
    expect(out[0].kind).toBe("snapshot");
    expect(out[0].datasetId).toBeNull(); // frozen means frozen — never dataset-bound
    expect(out[0].snapshot!.payload.data).toEqual([
      [0, 1],
      [5, 6],
    ]);
    expect(out[0].snapshot!.payload.series).toEqual([{ label: "m", unit: "emu" }]);
    expect(out[0].snapshot!.errorBars).toEqual([[1, [0.1, null]]]);
  });

  it("drops a snapshot window whose frozen bundle is missing or malformed — plot siblings survive", () => {
    const out = sanitizePlotWindows(
      [
        win({ id: "p1" }),
        win({ id: "s1", kind: "snapshot" }), // no bundle at all
        win({
          id: "s2",
          kind: "snapshot",
          snapshot: { payload: { data: "nope", series: [] } } as unknown as FrozenPlotBundle,
        }),
        win({
          id: "s3",
          kind: "snapshot",
          // column count breaks the data = [x, ...series] contract
          snapshot: {
            ...bundle(),
            payload: { ...bundle().payload, series: [] },
          } as FrozenPlotBundle,
        }),
      ],
      new Set(["d1"]),
    );
    expect(out.map((w) => w.id)).toEqual(["p1"]);
  });
});

describe("sanitizePlotWindows — worksheet/map document windows (item 17)", () => {
  it("round-trips the document kinds with a LIVE dataset binding — no snapshot bundle required", () => {
    const out = sanitizePlotWindows(
      [win({ id: "ws1", kind: "worksheet" }), win({ id: "m1", kind: "map" })],
      new Set(["d1"]),
    );
    expect(out.map((w) => w.kind)).toEqual(["worksheet", "map"]);
    // Unlike a snapshot, the binding survives (live documents, decision #4).
    expect(out.map((w) => w.datasetId)).toEqual(["d1", "d1"]);
  });

  it("clamps a document window's dead dataset ref to null without dropping the window", () => {
    const out = sanitizePlotWindows([win({ id: "ws1", kind: "worksheet", datasetId: "gone" })], new Set(["d1"]));
    expect(out).toHaveLength(1);
    expect(out[0].datasetId).toBeNull(); // the "dataset removed" empty state
  });

  it("defaults a document window's malformed view to defaultPlotView() (required but unused)", () => {
    const out = sanitizePlotWindows(
      [win({ id: "m1", kind: "map", view: { bogus: 1 } as unknown as PlotView })],
      new Set(["d1"]),
    );
    expect(out[0].view).toEqual(defaultPlotView());
  });
});

describe("nextPlotBg (item 18 — per-window background toggle)", () => {
  it("cycles theme -> light -> dark -> theme", () => {
    expect(nextPlotBg("theme")).toBe("light");
    expect(nextPlotBg("light")).toBe("dark");
    expect(nextPlotBg("dark")).toBe("theme");
  });
});

describe("nextLinkGroup (item 13 — cross-window link-group toggle)", () => {
  it("cycles null -> 1 -> 2 -> 3 -> null", () => {
    expect(nextLinkGroup(null)).toBe(1);
    expect(nextLinkGroup(1)).toBe(2);
    expect(nextLinkGroup(2)).toBe(3);
    expect(nextLinkGroup(3)).toBeNull();
  });

  it("clamps an out-of-range group straight back to null (defensive — sanitize should prevent it)", () => {
    expect(nextLinkGroup(99)).toBeNull();
  });
});

describe("tileLayout (item 6 — Tile Windows)", () => {
  it("returns one cell per window, all fitting inside bounds with no overlap in a 2x1 case", () => {
    const geoms = tileLayout(2, { width: 800, height: 400 });
    expect(geoms).toHaveLength(2);
    const [a, b] = geoms;
    expect(a.x).toBeLessThan(b.x); // side by side
    expect(a.y).toBe(b.y);
    expect(a.x + a.w).toBeLessThanOrEqual(800);
    expect(b.x + b.w).toBeLessThanOrEqual(800);
  });

  it("arranges 4 windows in a 2x2 grid", () => {
    const geoms = tileLayout(4, { width: 800, height: 600 });
    expect(geoms).toHaveLength(4);
    // Rows: 0,1 share y; 2,3 share a lower y. Cols: 0,2 share x; 1,3 share x.
    expect(geoms[0].y).toBe(geoms[1].y);
    expect(geoms[2].y).toBe(geoms[3].y);
    expect(geoms[2].y).toBeGreaterThan(geoms[0].y);
    expect(geoms[0].x).toBe(geoms[2].x);
  });

  it("stacks two windows vertically when minimum-width columns cannot fit", () => {
    const bounds = { width: 294, height: 478 };
    const geoms = tileLayout(2, bounds);
    expect(geoms).toHaveLength(2);
    expect(geoms[0].x).toBe(geoms[1].x);
    expect(geoms[0].y).toBeLessThan(geoms[1].y);
    for (const g of geoms) {
      expect(g.x + g.w).toBeLessThanOrEqual(bounds.width);
      expect(g.y + g.h).toBeLessThanOrEqual(bounds.height);
    }
  });

  it("floors cell size at a sane minimum instead of collapsing to zero", () => {
    const geoms = tileLayout(9, { width: 100, height: 100 });
    for (const g of geoms) {
      expect(g.w).toBeGreaterThanOrEqual(200);
      expect(g.h).toBeGreaterThanOrEqual(140);
    }
  });

  it("returns [] for a non-positive count", () => {
    expect(tileLayout(0, { width: 800, height: 600 })).toEqual([]);
    expect(tileLayout(-1, { width: 800, height: 600 })).toEqual([]);
  });
});

describe("cascadeLayout (item 6 — Cascade Windows)", () => {
  it("matches cascadeGeometry applied to each index in turn", () => {
    const geoms = cascadeLayout(3);
    expect(geoms).toEqual([cascadeGeometry(0), cascadeGeometry(1), cascadeGeometry(2)]);
  });

  it("returns [] for zero windows", () => {
    expect(cascadeLayout(0)).toEqual([]);
  });
});

describe("zOrderIds (item 6 — z-order-aware focus cycling)", () => {
  it("sorts back-to-front by ascending z", () => {
    const wins = [win({ id: "a", z: 5 }), win({ id: "b", z: 1 }), win({ id: "c", z: 3 })];
    expect(zOrderIds(wins)).toEqual(["b", "c", "a"]);
  });

  it("is a stable sort — equal-z windows keep their creation (array) order", () => {
    const wins = [win({ id: "a", z: 0 }), win({ id: "b", z: 0 }), win({ id: "c", z: 0 })];
    expect(zOrderIds(wins)).toEqual(["a", "b", "c"]);
  });
});

describe("displayedWindowTitle / dedupeWindowTitle (item 10 — default titles)", () => {
  const datasets = [{ id: "d1", name: "MyData" }];

  it("prefers the window's own explicit title over its dataset's name", () => {
    expect(displayedWindowTitle(win({ title: "Custom", datasetId: "d1" }), datasets)).toBe("Custom");
  });

  it("falls back to the bound dataset's name, then to 'Untitled graph'", () => {
    expect(displayedWindowTitle(win({ title: "", datasetId: "d1" }), datasets)).toBe("MyData");
    expect(displayedWindowTitle(win({ title: "", datasetId: null }), datasets)).toBe("Untitled graph");
    expect(displayedWindowTitle(win({ title: "", datasetId: "gone" }), datasets)).toBe("Untitled graph");
  });

  it("dedupeWindowTitle leaves a unique name alone and suffixes a taken one", () => {
    expect(dedupeWindowTitle("MyData", ["Other"])).toBe("MyData");
    expect(dedupeWindowTitle("MyData", ["MyData"])).toBe("MyData (2)");
    expect(dedupeWindowTitle("MyData", ["MyData", "MyData (2)"])).toBe("MyData (3)");
  });
});

// snapMovePosition / snapResizeSize (item 12 — edge/sibling snapping) moved
// to lib/windowSnap.test.ts alongside the extracted functions (F2.3j).

describe("dropGeometry (item 14 — drop onto empty canvas)", () => {
  const bounds = { width: 1200, height: 800 };

  it("places a default-sized window with its top-left at the drop point", () => {
    expect(dropGeometry(100, 60, bounds)).toEqual({ x: 100, y: 60, w: 480, h: 360 });
  });

  it("clamps a near-edge drop so the whole frame stays inside the bounds", () => {
    const g = dropGeometry(1190, 790, bounds);
    expect(g.x).toBe(1200 - 480);
    expect(g.y).toBe(800 - 360);
  });

  it("clamps a negative drop point to the origin", () => {
    const g = dropGeometry(-50, -50, bounds);
    expect(g.x).toBe(0);
    expect(g.y).toBe(0);
  });

  it("degrades to the origin when the canvas is smaller than the default window", () => {
    const g = dropGeometry(100, 100, { width: 300, height: 200 });
    expect(g.x).toBe(0);
    expect(g.y).toBe(0);
  });
});


// BUG-014 round 4. `seriesLabels` used to be cast straight out of the parsed
// `.dwk` (`typeof o.seriesLabels === "object" ? (o.seriesLabels as
// Record<number, string>) : {}`), so a hand-edited or corrupted document
// could carry ANY value type into the live view. `null` was survivable (every
// consumer uses `??`); a number was not — it reached `buildOpts`, which hands
// the label to `richtext.hasMarkup`, whose `s.includes("$")` threw an
// UNCAUGHT TypeError and took the Stage canvas down. The two sibling restore
// paths (`plotRecipeIO`, `techniqueViewMemory`) already validated this field;
// this one now shares their validator (`lib/sanitizeRecord.keyedRecord`).
describe("sanitizePlotView — seriesLabels values (BUG-014 round 4)", () => {
  it("keeps string renames and drops every other value type", () => {
    const v = sanitizePlotView({
      seriesLabels: { 1: 42, 2: "ok", 3: null, 4: { toString: () => "nope" }, 5: true },
    });
    expect(v.seriesLabels).toEqual({ 2: "ok" });
  });

  it("degrades a non-object seriesLabels to an empty map", () => {
    expect(sanitizePlotView({ seriesLabels: "Loop 1" }).seriesLabels).toEqual({});
    expect(sanitizePlotView({ seriesLabels: null }).seriesLabels).toEqual({});
    expect(sanitizePlotView({}).seriesLabels).toEqual({});
  });

  // The canvas half of the same fix: drive the real builder with what the
  // sanitizer returns for a hand-edited document, the way every render path
  // does (`args.seriesLabels?.[i]`). Before the validation this threw
  // `TypeError: s.includes is not a function` at `richtext.hasMarkup`.
  it("leaves the canvas builder with nothing that can throw in richtext", () => {
    const payload: PlotPayload = {
      data: [
        [0, 1, 2],
        [10, 20, 30],
      ],
      series: [{ label: "Signal", unit: "au" }],
      xLabel: "Field",
      xUnit: "Oe",
    };
    const view = sanitizePlotView({ seriesLabels: { 0: 42 } });
    const opts = buildOpts(payload, {
      width: 600,
      height: 400,
      xScale: "linear",
      yScale: "linear",
      tool: "zoom",
      seriesLabels: [view.seriesLabels[0]],
      onReadout: () => {},
    });
    // Not merely "did not throw": the series falls back to its derived label.
    expect((opts.series?.[1] as { label?: string }).label).toBe("Signal (au)");
  });
});
