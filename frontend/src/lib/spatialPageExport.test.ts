import { describe, expect, it } from "vitest";

import type { SpatialPanel } from "./multipanel";
import { defaultPageSetup } from "./pageGeometry";
import { buildSpatialPageRequest, canExportSpatialPage } from "./spatialPageExport";
import type { DataStruct } from "./types";

function panel(overrides: Partial<SpatialPanel> = {}): SpatialPanel {
  return {
    datasetId: "ds1",
    xKey: 0,
    yKeys: [1, 2],
    xLim: [0, 1],
    yLim: [0, 1],
    xLog: false,
    yLog: false,
    row: 0,
    col: 0,
    pageRect: { left: 0.1, top: 0.2, width: 0.3, height: 0.4 },
    ...overrides,
  };
}

function ds(): DataStruct {
  return {
    time: [0, 1, 2],
    values: [
      [1, 2, 3],
      [3, 4, 5],
      [5, 6, 7],
    ],
    labels: ["a", "b", "c"],
    units: ["", "", ""],
    metadata: {},
  };
}

describe("canExportSpatialPage", () => {
  it("false with no panels, no page model, or a panel missing pageRect", () => {
    const ps = defaultPageSetup();
    expect(canExportSpatialPage(null, ps)).toBe(false);
    expect(canExportSpatialPage([], ps)).toBe(false);
    expect(canExportSpatialPage([panel()], null)).toBe(false);
    expect(canExportSpatialPage([panel({ pageRect: undefined })], ps)).toBe(false);
  });

  it("true when every panel has a valid, in-bounds pageRect and a page model exists", () => {
    expect(canExportSpatialPage([panel(), panel({ col: 1 })], defaultPageSetup())).toBe(true);
  });
});

describe("buildSpatialPageRequest", () => {
  it("sends the page's background colour only when it has one", () => {
    const data = new Map([["ds1", ds()]]);
    const ps = defaultPageSetup();
    const base = { xFmt: { mode: "auto", digits: 2 }, yFmt: { mode: "auto", digits: 2 }, showGrid: false, showAxisBox: true } as const;
    expect(buildSpatialPageRequest([panel()], data, ps, base)).not.toHaveProperty("background");
    expect(buildSpatialPageRequest([panel()], data, ps, { ...base, pageBackground: "#ffe4b5" })?.background).toBe("#ffe4b5");
  });

  it("passes each panel's pageRect through untouched as [x, y, w, h]", () => {
    const p = panel({ pageRect: { left: 0.05, top: 0.15, width: 0.4, height: 0.5 } });
    const spec = buildSpatialPageRequest([p], new Map([["ds1", ds()]]), defaultPageSetup());
    expect(spec).not.toBeNull();
    expect(spec!.panels[0].page_rect).toEqual([0.05, 0.15, 0.4, 0.5]);
  });

  it("never sends a margins override -- the pageRect already embeds the true page margins", () => {
    const spec = buildSpatialPageRequest([panel()], new Map([["ds1", ds()]]), defaultPageSetup());
    const overrides = spec!.panels[0].figure.overrides;
    expect(overrides == null || !("margins" in overrides)).toBe(true);
  });

  it('defaults label_format to "none" (an Origin page recreation, not a lettered figure)', () => {
    const spec = buildSpatialPageRequest([panel()], new Map([["ds1", ds()]]), defaultPageSetup());
    expect(spec!.label_format).toBe("none");
  });

  it("sizes the page from PageSetup's own width/height in inches", () => {
    const ps = { ...defaultPageSetup(), width: 8, height: 6 };
    const spec = buildSpatialPageRequest([panel()], new Map([["ds1", ds()]]), ps);
    expect(spec!.width_in).toBe(8);
    expect(spec!.height_in).toBe(6);
  });

  it("drops hidden channels and carries this panel's own axis state into the figure payload", () => {
    const dataset = ds();
    const p = panel({ yKeys: [1, 2], hiddenChannels: [2], xLog: true, yLog: false, xStep: 0.5 });
    const spec = buildSpatialPageRequest([p], new Map([["ds1", dataset]]), defaultPageSetup());
    const fig = spec!.panels[0].figure;
    expect(fig.dataset).toBe(dataset);
    expect(fig.y_keys).toEqual([1]);
    expect(fig.x_log).toBe(true);
    expect(fig.y_log).toBe(false);
    expect(fig.x_step).toBe(0.5);
  });

  // BUG-014 review round: the decoded caption is PRESENTATION and rides
  // `series_styles[i].legend`, so the wire dataset keeps the workbook's own
  // column names (it used to ship `["a", "Measured", "_nolegend_"]` as
  // `dataset.labels`, which the backend then re-composed as
  // "Measured (au)" -- BUG-014's symptom on this builder).
  it("carries decoded partial legend entries as presentation, leaving the data labels real", () => {
    const dataset = ds();
    const p = panel({
      seriesLabels: { 1: "Measured" },
      legendTitle: "SLD",
      legendFrameXY: [0.2, 0.3],
    });
    const fig = buildSpatialPageRequest(
      [p],
      new Map([["ds1", dataset]]),
      defaultPageSetup(),
    )!.panels[0].figure;
    expect(fig.dataset).toBe(dataset);
    expect(fig.dataset.labels).toEqual(["a", "b", "c"]);
    expect(dataset.labels).toEqual(["a", "b", "c"]);
    // `y_keys` is [1, 2] here, so entry 0 is the captioned channel and entry 1
    // is the uncaptioned one matplotlib suppresses by its leading "_".
    expect(fig.series_styles?.map((st) => st?.legend)).toEqual(["Measured", "_nolegend_"]);
    expect(fig.overrides?.legend).toEqual({
      show: true,
      loc: "axes",
      anchor: [0.2, 0.3],
      title: "SLD",
    });
  });

  // BUG-016 round 3: `buildExportStyles` records `colorDerived` on every
  // colour it emits so a PINNED array can say later whether the user chose
  // it. That flag is a document field and must never reach a request -- this
  // path is one of the three wire boundaries that removes it.
  it("sends no colorDerived provenance flag on a page panel's styles", () => {
    const fig = buildSpatialPageRequest(
      [panel({ seriesStyles: { 1: { width: 3 } } })],
      new Map([["ds1", ds()]]),
      defaultPageSetup(),
    )!.panels[0].figure;
    const styles = fig.series_styles ?? [];
    expect(styles.length).toBeGreaterThan(0);
    for (const st of styles) expect(Object.keys(st ?? {})).not.toContain("colorDerived");
    // Non-vacuous: the panel's own styling still rides along.
    expect(styles.map((st) => st?.width)).toContain(3);
  });

  it("adds no legend field at all when the panel decoded no captions", () => {
    const fig = buildSpatialPageRequest(
      [panel()],
      new Map([["ds1", ds()]]),
      defaultPageSetup(),
    )!.panels[0].figure;
    for (const st of fig.series_styles ?? []) expect(st == null || !("legend" in st)).toBe(true);
  });

  it("does not invent a legend when the panel has no decoded legend content", () => {
    const fig = buildSpatialPageRequest(
      [panel()],
      new Map([["ds1", ds()]]),
      defaultPageSetup(),
    )!.panels[0].figure;
    expect(fig.overrides?.legend).toEqual({ show: false });
  });

  it("carries every finite annotation through, including axis:1 ones (GUI_INTERACTION #12 slice 4c)", () => {
    // The wire schema has no per-annotation axis tag (same as the
    // single-figure path's liveViewOverrides), so an axis:1 mark rides
    // through unchanged rather than being dropped — see the module doc.
    const fig = buildSpatialPageRequest(
      [panel({
        annotations: [
          { id: "a1", x: 0.2, y: 0.4, text: "primary" },
          { id: "a2", x: 0.3, y: 0.5, text: "secondary", axis: 1 },
        ],
      })],
      new Map([["ds1", ds()]]),
      defaultPageSetup(),
    )!.panels[0].figure;
    expect(fig.overrides?.annotations).toEqual([
      { x: 0.2, y: 0.4, text: "primary" },
      { x: 0.3, y: 0.5, text: "secondary" },
    ]);
  });

  it("a Figure Page panel carries the lines drawn on its layer, in data units, and none when it has none", () => {
    const line = { id: "figmark-k-0", kind: "arrow" as const, x1: 0.5, y1: 0, x2: 0.9, y2: 1, anchor: "data" as const, stroke: "#EF0000", width: 1.5, dash: true, fill: "#00000000", opacity: 0.4 };
    const req = buildSpatialPageRequest([panel({ shapes: [line] }), panel({ col: 1 })], new Map([["ds1", ds()]]), defaultPageSetup())!;
    expect(req.panels[0].figure.overrides?.shapes).toEqual([{ kind: "arrow", x1: 0.5, y1: 0, x2: 0.9, y2: 1, stroke: "#EF0000", width: 1.5, dash: true, fill: "#00000000", opacity: 0.4 }]);
    expect(req.panels[1].figure.overrides?.shapes).toBeUndefined();
  });

  it("a Figure Page panel carries a text box's dot:false and its size converted from canvas px to pt", () => {
    const fig = buildSpatialPageRequest(
      [panel({ annotations: [{ id: "t", x: 0.2, y: 0.4, text: "box", dot: false, size: 14 }, { id: "p", x: 0.3, y: 0.5, text: "pk" }] })],
      new Map([["ds1", ds()]]),
      defaultPageSetup(),
    )!.panels[0].figure;
    expect(fig.overrides?.annotations).toEqual([
      { x: 0.2, y: 0.4, text: "box", size: 10.5, dot: false },
      { x: 0.3, y: 0.5, text: "pk" },
    ]);
  });

  it("carries y2 curves through (GUI_INTERACTION #12 slice 4c: real twinx support) instead of omitting them", () => {
    const fig = buildSpatialPageRequest(
      [panel({ yKeys: [1, 2], y2Keys: [2] })],
      new Map([["ds1", ds()]]),
      defaultPageSetup(),
    )!.panels[0].figure;
    expect(fig.y_keys).toEqual([1, 2]); // full plotted list, primary + y2
    expect(fig.y2_keys).toEqual([2]); // the y2 subset
  });

  it("a panel made solely of a y2 overlay still renders (no longer fails the whole export closed)", () => {
    const spec = buildSpatialPageRequest(
      [panel({ yKeys: [1], y2Keys: [1] })],
      new Map([["ds1", ds()]]),
      defaultPageSetup(),
    );
    expect(spec).not.toBeNull();
    const fig = spec!.panels[0].figure;
    expect(fig.y_keys).toEqual([1]);
    expect(fig.y2_keys).toEqual([1]);
  });

  it("gates y2_lim/minor-ticks to panels that actually plot a y2 channel", () => {
    const withY2 = buildSpatialPageRequest(
      [panel({ yKeys: [1, 2], y2Keys: [2], y2Lim: [1, 100], y2Log: true })],
      new Map([["ds1", ds()]]),
      defaultPageSetup(),
    )!.panels[0].figure;
    expect(withY2.overrides?.y2_lim).toEqual([1, 100]);
    expect(withY2.overrides?.ticks).toEqual({ minor: "log" });
    expect(withY2.y2_scale).toBe("log");

    // A y2Lim/y2Log decoded on the panel but no y2Keys plotted at all —
    // must not leak a stale y2_lim/minor-ticks with no y2 axis to apply it to.
    const noY2Plotted = buildSpatialPageRequest(
      [panel({ yKeys: [1, 2], y2Lim: [1, 100], y2Log: true })],
      new Map([["ds1", ds()]]),
      defaultPageSetup(),
    )!.panels[0].figure;
    expect(noY2Plotted.overrides?.y2_lim).toBeUndefined();
    expect(noY2Plotted.overrides?.ticks).toBeUndefined();
    expect(noY2Plotted.y2_keys).toBeUndefined();
  });

  it("omits y2_label to let the backend auto-derive it, unless the panel decoded one", () => {
    const derived = buildSpatialPageRequest(
      [panel({ yKeys: [1, 2], y2Keys: [2] })],
      new Map([["ds1", ds()]]),
      defaultPageSetup(),
    )!.panels[0].figure;
    expect(derived.y2_label).toBeUndefined();

    const decoded = buildSpatialPageRequest(
      [panel({ yKeys: [1, 2], y2Keys: [2], y2AxisLabel: "SLD (10⁻⁶ Å⁻²)" })],
      new Map([["ds1", ds()]]),
      defaultPageSetup(),
    )!.panels[0].figure;
    expect(decoded.y2_label).toBe("SLD (10⁻⁶ Å⁻²)");
  });

  it("gives the secondary axis the page's Y tick format (#54 pass B — it used to be dropped)", () => {
    // REGRESSION (fails before ORIGIN_FILE_DECODE_PLAN #54 pass B): a
    // SpatialPanel carries no per-panel y2 tick format, and this path used to
    // send `y_fmt` while simply omitting `y2_fmt`. The backend has no inherit
    // rule (calc/figure_y2.draw_secondary_axes passes y_fmt straight to
    // apply_tick_formats; None = no formatter), so a page export rendered its
    // PRIMARY axis in the chosen format beside a DEFAULT-formatted secondary
    // axis — while the screen showed both formatted, because uplotOpts does
    // inherit (`y2Fmt ? tickFormatter(y2Fmt) : yValues`). The single-figure
    // export path applied the inherit rule all along; only this hand-copy of
    // its derivation missed it.
    const fig = buildSpatialPageRequest(
      [panel({ yKeys: [1, 2], y2Keys: [2] })],
      new Map([["ds1", ds()]]),
      defaultPageSetup(),
      {
        xFmt: { mode: "auto", digits: 2 },
        yFmt: { mode: "sci", digits: 3 },
        showGrid: false,
        showAxisBox: false,
      },
    )!.panels[0].figure;
    expect(fig.y_fmt).toEqual({ mode: "sci", digits: 3 });
    expect(fig.y2_fmt).toEqual({ mode: "sci", digits: 3 });
  });

  it('leaves y2_fmt off when the page format is "auto" (axisFmtParam omits it)', () => {
    // The inherit rule must not start SENDING a format where none was sent
    // before: "auto" is exactly what `axisFmtParam` maps back to undefined,
    // so the ordinary request stays byte-identical to the pre-pass-B one.
    const fig = buildSpatialPageRequest(
      [panel({ yKeys: [1, 2], y2Keys: [2] })],
      new Map([["ds1", ds()]]),
      defaultPageSetup(),
      {
        xFmt: { mode: "auto", digits: 2 },
        yFmt: { mode: "auto", digits: 2 },
        showGrid: false,
        showAxisBox: false,
      },
    )!.panels[0].figure;
    expect(fig.y_fmt).toBeUndefined();
    expect(fig.y2_fmt).toBeUndefined();
  });

  it("the primary-axis single-channel Y-label fallback never borrows a y2 channel's name", () => {
    // channel 1 is the LONE primary series, channel 2 is a y2 overlay —
    // the auto-derived y_label must describe channel 1 ("b"), not channel 2.
    const fig = buildSpatialPageRequest(
      [panel({ yKeys: [1, 2], y2Keys: [2] })],
      new Map([["ds1", ds()]]),
      defaultPageSetup(),
    )!.panels[0].figure;
    expect(fig.y_label).toBe("b");
  });

  it("carries page appearance, panel limits, and log minor-tick state", () => {
    const fig = buildSpatialPageRequest(
      [panel({ xLim: [2, 8], yLim: [0.01, 10], yLog: true })],
      new Map([["ds1", ds()]]),
      defaultPageSetup(),
      {
        xFmt: { mode: "eng", digits: 2 },
        yFmt: { mode: "sci", digits: 1 },
        showGrid: false,
        showAxisBox: true,
      },
    )!.panels[0].figure;
    expect(fig.x_fmt).toEqual({ mode: "eng", digits: 2 });
    expect(fig.y_fmt).toEqual({ mode: "sci", digits: 1 });
    expect(fig.overrides).toMatchObject({
      x_lim: [2, 8],
      y_lim: [0.01, 10],
      grid: false,
      spines: { top: true, right: true },
      ticks: { minor: "log" },
    });
  });

  it("an explicitly-blank decoded axis title (null) exports as blank, not auto-derived", () => {
    const p = panel({ xAxisLabel: null });
    const spec = buildSpatialPageRequest([p], new Map([["ds1", ds()]]), defaultPageSetup());
    expect(spec!.panels[0].figure.x_label).toBe("");
  });

  it("null when any panel lacks a valid pageRect (fail-closed, no grid fallback)", () => {
    const spec = buildSpatialPageRequest(
      [panel(), panel({ col: 1, pageRect: undefined })],
      new Map([["ds1", ds()]]),
      defaultPageSetup(),
    );
    expect(spec).toBeNull();
  });

  it("null when a pageRect is out of the [0,1] page bounds", () => {
    const p = panel({ pageRect: { left: 0.8, top: 0.1, width: 0.5, height: 0.4 } });
    expect(buildSpatialPageRequest([p], new Map([["ds1", ds()]]), defaultPageSetup())).toBeNull();
  });

  it("null when there is no page model", () => {
    expect(buildSpatialPageRequest([panel()], new Map([["ds1", ds()]]), null)).toBeNull();
  });

  it("null with no panels", () => {
    expect(buildSpatialPageRequest([], new Map([["ds1", ds()]]), defaultPageSetup())).toBeNull();
  });

  it("null when a panel's dataset isn't in the resolved map (dead source)", () => {
    expect(buildSpatialPageRequest([panel()], new Map(), defaultPageSetup())).toBeNull();
  });
});

// ── P3.3 auto dash/marker cycle: the spatial page's half ────────────────────
// The spatial cells are the second (and only other) render pair that cycles.
// The first cut skipped them on the grounds that "its per-panel index space
// does not line up with the per-cell style lists" — it does, exactly:
// `useMultiPanelStage.ts` builds its cell styles, its legend entries AND this
// request's `series_styles` from the same `spatialPlottedChannels(panel)` list,
// hidden channels already dropped on both sides. So plain display order is one
// shared position space and the two can be pinned against each other.
describe("auto dash/marker cycle — spatial page export (P3.3)", () => {
  const appearance = {
    xFmt: { mode: "auto" as const, digits: 2 },
    yFmt: { mode: "auto" as const, digits: 2 },
    showGrid: true,
    showAxisBox: false,
  };
  const request = (over: Partial<SpatialPanel>, autoSeriesStyles: boolean) =>
    buildSpatialPageRequest([panel(over)], new Map([["ds1", ds()]]), defaultPageSetup(), {
      ...appearance,
      autoSeriesStyles,
    });
  const lines = (spec: ReturnType<typeof buildSpatialPageRequest>) =>
    (spec!.panels[0].figure.series_styles ?? []).map((s) => s?.line);

  it("OFF: no dash is encoded — the request is what it was before the cycle", () => {
    expect(lines(request({ yKeys: [1, 2] }, false))).toEqual([undefined, undefined]);
  });

  it("ON: each panel's series cycle by their position within THAT panel", () => {
    // Per-panel, not page-wide: the cell canvas indexes its own series list
    // from 0, so panel 2's first curve is solid there and must be solid here.
    expect(lines(request({ yKeys: [1, 2] }, true))).toEqual(["solid", "dashed"]);
  });

  it("ON: a hidden channel is dropped on BOTH sides, so positions still line up", () => {
    // `spatialPlottedChannels` filters hidden for the canvas and for this
    // request alike — unlike the single-figure path, there is no unfiltered
    // list to reconcile against, and this pins that it stays that way.
    const spec = request({ yKeys: [1, 2], hiddenChannels: [1] }, true);
    expect(spec!.panels[0].figure.y_keys).toEqual([2]);
    expect(lines(spec)).toEqual(["solid"]);
  });

  it("ON: an explicit per-series line still wins", () => {
    const spec = request({ yKeys: [1, 2], seriesStyles: { 2: { line: "solid" } } }, true);
    expect(lines(spec)).toEqual(["solid", "solid"]);
  });

  it("no appearance bag at all leaves the request uncycled (the default)", () => {
    const spec = buildSpatialPageRequest([panel()], new Map([["ds1", ds()]]), defaultPageSetup());
    expect((spec!.panels[0].figure.series_styles ?? []).map((s) => s?.line)).toEqual([
      undefined,
      undefined,
    ]);
  });

  it("each cell's unstyled series draw in the Preferences default trace, explicit styles win", () => {
    const spec = buildSpatialPageRequest(
      [panel({ yKeys: [1, 2], seriesStyles: { 2: { width: 2 } } })], new Map([["ds1", ds()]]), defaultPageSetup(),
      { ...appearance, defaultTrace: "Scatter" },
    );
    expect(spec!.panels[0].figure.series_styles).toMatchObject([
      { width: 0, marker: true, marker_size: 5 },
      { width: 2, marker: true, marker_size: 5 },
    ]);
  });
});

// PRIMARY_SOFTWARE_AUDIT_PLAN P3.3 residual close: `appearance.greyscale` is
// ONE page-level choice, threaded onto EVERY panel's own `FigureSpec`
// (lib/exportPageCommand.ts applies it uniformly — this composer has no
// per-panel UI), byte-identical to before when off/omitted (mirrors the
// single-figure dialog's own wire convention).
describe("greyscale (print-safe) page export — P3.3 residual", () => {
  const baseAppearance = {
    xFmt: { mode: "auto" as const, digits: 2 },
    yFmt: { mode: "auto" as const, digits: 2 },
    showGrid: true,
    showAxisBox: false,
  };

  it("threads greyscale: true onto EVERY panel's figure spec when opted in", () => {
    const spec = buildSpatialPageRequest(
      [panel(), panel({ col: 1, pageRect: { left: 0.55, top: 0.2, width: 0.3, height: 0.4 } })],
      new Map([["ds1", ds()]]),
      defaultPageSetup(),
      { ...baseAppearance, greyscale: true },
    );
    expect(spec!.panels).toHaveLength(2);
    expect(spec!.panels[0].figure.greyscale).toBe(true);
    expect(spec!.panels[1].figure.greyscale).toBe(true);
  });

  it("omits greyscale from every panel when off, matching the single-figure wire convention", () => {
    const spec = buildSpatialPageRequest(
      [panel()],
      new Map([["ds1", ds()]]),
      defaultPageSetup(),
      { ...baseAppearance, greyscale: false },
    );
    expect("greyscale" in spec!.panels[0].figure).toBe(false);
  });

  it("omits greyscale when the appearance bag omits it entirely (today's default)", () => {
    const spec = buildSpatialPageRequest([panel()], new Map([["ds1", ds()]]), defaultPageSetup(), baseAppearance);
    expect("greyscale" in spec!.panels[0].figure).toBe(false);
  });

  it("omits greyscale with no appearance bag at all", () => {
    const spec = buildSpatialPageRequest([panel()], new Map([["ds1", ds()]]), defaultPageSetup());
    expect("greyscale" in spec!.panels[0].figure).toBe(false);
  });
});

describe("buildSpatialPageRequest error bars (Origin error-bar plots, lane E2)", () => {
  it("exports the bars the panel's canvas draws: Origin's asymmetric halves and the errKeys whiskers", () => {
    // channel 1 plotted with +0 / -2 halves, as the cell's spans draw them
    const p = panel({
      yKeys: [1], hiddenChannels: [0, 2],
      errors: [{ channel: 0, target: 1, axis: "y", side: "+" }, { channel: 2, target: 1, axis: "y", side: "-" }],
    });
    const spec = buildSpatialPageRequest([p], new Map([["ds1", ds()]]), defaultPageSetup());
    expect(spec!.panels[0].figure.error_spans).toEqual([{ y: { plus: [1, 3, 5], minus: [3, 5, 7] } }]);
    // a symmetric errKeys pairing exports too (the cell draws it as whiskers)
    const sym = buildSpatialPageRequest([panel({ yKeys: [1], hiddenChannels: [2], errKeys: { 1: 2 } })], new Map([["ds1", ds()]]), defaultPageSetup());
    expect(sym!.panels[0].figure.error_spans).toEqual([{ y: { plus: [3, 5, 7], minus: [3, 5, 7] } }]);
    // and a panel without bars carries no field
    expect(buildSpatialPageRequest([panel()], new Map([["ds1", ds()]]), defaultPageSetup())!.panels[0].figure.error_spans).toBeUndefined();
  });
});
