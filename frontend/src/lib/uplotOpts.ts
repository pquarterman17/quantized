// Build uPlot options from live design tokens, so the plot restyles for free
// when theme/accent change. The plot canvas stays dark in both themes.

import { bareSecondsUnit } from "./dateAxisUnit";
import type { ShapePluginArgs } from "./uplotShapePlugins";
import { thinnedStep } from "./thinFixedStep";
import type { ErrorSpan } from "./errorbars";
import type { CutPart } from "./axisBreakNote";
import type uPlot from "uplot";

import type { GestureHandlers } from "./uplotGestureTools";
import { axisExtrasApplier, clockAxis, extraYAxesPusher, gadgetPlugins, toolPlugins } from "./axisExtrasHook";
import { categoricalTickFormatter, categoricalXAxis } from "./categoricalTicks"; // moved out (line pin); re-exported
export { categoricalTickFormatter };

import type { ColorScatterSpec } from "./colorscatter";
// The palette (cssVar / SERIES_VARS / seriesColor) now lives beside the P3.3
// cycle in ./seriesStyleCycle: hue by display position there, dash and glyph by
// display position there too, one position space for both. Moved to fund this
// file's shrink-only pin, and so lib/exportStyles.ts no longer imports the whole
// plot builder to resolve a colour; re-exported so no importer had to change.
export { cssVar, SERIES_VARS, seriesColor } from "./seriesStyleCycle";
import { cssVar, type SeriesCycle } from "./seriesStyleCycle";
import type { Measurement } from "./measure";
import type { FwhmResult } from "./peakwidth";
import type { PlotBg } from "./plotview";
import type { PlotPayload } from "./plotdata";
import type { GadgetMode } from "./quickfit";
import type { RegionStats } from "./regionStats";
import { richLabelAst, type RichNode } from "./richtext";
import { BLANK_TITLE, clipAxisTitle, drawnOnAxis, isBlankTitle, overlaysSheets, sharedAxisTitle, stripSheet } from "./sharedAxisTitle";
import { logGridSplits, logMajorTickFilter, scaleFilter, spansDecade } from "./logTicks";
import { autoFactorTopPad, autoLogTickValues, autoMultiplierAllowed, autoPlainValues, drawAutoFactors, autoTickValues, autoUnpadded, splitsIncrement, stripNegZero, type TickValues } from "./autoTickValues";
export { logMajorTickFilter };
import { decimalsForIncrement, pow10 } from "./ticks";
import { zeroOffAxes } from "./barZeroOff";
import { padMarkerScales } from "./bubblePad";
import { ERROR_CAP_HALF_PX, emptyLogRange, errorRange, errorReach, fullYExtents, withXBarRows } from "./uplotErrorRange";
import { marks } from "./marksLoader";
import { categoryPadRange } from "./categoryXRange";
import { fixedXScale, fixedYScale, fullXExtents, scannedXRange, xIsAscending, xSortedFast } from "./uplotXRange";
export { xIsAscending }; // its home moved to ./uplotXRange; PlotViewport and the tests still import it from here
import { dateTickTexts } from "./dateTickText";
import { dateAwareXFmt, type Annotation, type AxisFormat, type AxisLabelStyle, type AxisScale, type DefaultTrace, type RefLine, type RegionShade, type SeriesStyle, type Shape } from "./types";
import {
  axisBoxPlugin,
  colorScatterPlugin,
  errorBarsPlugin,
  errorSpansPlugin,
  regionShadePlugin,
} from "./uplotOverlays";
import type { AnnotationEditOpts } from "./annotationGeometry";
import { selectSpan } from "./uplotPointer";
import { regionLiveBoxHook, regionSelectPick, selectBoxPick } from "./uplotRegionBox";
import { richLabels, type AxisLabelEditOpts } from "./richLabelsLoader"; // the title drawing is a lazy chunk; until it lands uPlot draws plain titles
import { buildSeriesDefs, type SeriesColors } from "./uplotSeries";
import { loadedAnnotations } from "./annotationsLoader";
import { regionDecor } from "./regionDecorLoader";
import { loadedShapes } from "./shapesLoader";
import type { PeakMarkerCandidate } from "./peakMarkerHit";
import type { AnchorPoint } from "./uplotAnchors";
import { dateAxisSplits } from "./dateAxisSplits";
import { xLabelRightPad, xTickSpace, yTickSpace } from "./uplotRightPad";
import { isTurned, orientArgs, orientAxes, orientPlugins } from "./uplotOrient";
import { withUnit } from "./unitDisplay";
import { pageTitleRatio } from "./originTextSize";
import { fitTickPx, PLOT_TEMPLATES } from "./plotTemplates";
import { measuredYAxisSize } from "./uplotAxisSize";
import type { PanelFrame } from "./panelFrame";
import { frameReadyHook } from "./plotFrameDraw";
import type { ResolvedExtraY } from "./multiY";
export { withUnit }; // eager callers import it here: ~260 B less first-paint JS than direct
import { readoutStacks, viewHistoryPlugin, wheelZoomPlugin, type PlotViewBounds, type Readout } from "./uplotTools";
import { FIGURE_FAMILY } from "./figureFont";
import { noteNumberBoxes } from "./pageLabelNumbers";

export type PlotTool =
  | "pointer"
  | "zoom"
  | "pan"
  | "cursor"
  | "region"
  | "select" | "lasso" | "pick"
  | "measure"
  | "stats"
  | "integ"
  | "fwhm"
  | "qfit";

/** uPlot concatenates every plugin hook value and later calls each entry.
 * Optional draw-only hooks are represented as `undefined` by several plugin
 * factories; omit those keys before uPlot can turn them into `[undefined]`. */
function compactPluginHooks(plugin: uPlot.Plugin): uPlot.Plugin {
  const hooks = Object.fromEntries(
    Object.entries(plugin.hooks).filter(([, callback]) => callback !== undefined),
  ) as uPlot.Plugin["hooks"];
  return { ...plugin, hooks };
}

/** The concrete design-token values a plot window's EFFECTIVE background
 *  resolves to (item 18, owner request 2026-07-09): the canvas background
 *  colour (for the hosting DOM element's inline style — uPlot itself has no
 *  "background" option; it draws on a transparent canvas over whatever CSS
 *  supplies), the grid/ink colours `buildOpts` draws axes/overlays with, and
 *  whether that background reads as dark (feeds `resolveDrawColor`'s
 *  contrast math below). "theme" (default) reproduces today's behaviour —
 *  the plot canvas stays dark regardless of the app's global light/dark
 *  theme (see `styles/colors.css`'s `--axes-bg` doc) — until a window is
 *  explicitly pinned to "light" (Origin's white graph page) or "dark". The
 *  "dark"/"light" token pairs are MODE-scoped, not theme-scoped (same value
 *  regardless of the app's `[data-theme]` — see colors.css), so a window
 *  stays correctly readable even when its own override disagrees with the
 *  surrounding chrome's theme. The single resolution chokepoint: both
 *  `buildOpts` (canvas draw colours) and the window-chrome components
 *  (`PlotStage`/`PlotWindowFrame`, inline container background) call this. */
export interface PlotBgTokens {
  axesBg: string;
  gridColor: string;
  inkColor: string;
  inkDimColor: string;
  isDark: boolean;
}

/** The app's current global theme. Read from the DOM rather than the store so
 *  this stays a pure-ish helper the canvas builders can call — `[data-theme]`
 *  is where the theme actually lives (store/prefs stamps it onto <html>). */
function appThemeIsDark(): boolean {
  if (typeof document === "undefined") return true; // SSR/tests: match the default
  return document.documentElement.dataset.theme !== "light";
}

export function resolvePlotBg(bg?: PlotBg): PlotBgTokens {
  // "theme" now FOLLOWS the app theme (owner request 2026-07-25). It used to
  // resolve dark unconditionally, so switching the app to light left the plot
  // canvas dark — which reads as a rendering bug rather than a design choice.
  // An explicit per-window "light"/"dark" pin still overrides, and those use
  // the MODE-scoped token pairs, which stay theme-invariant so a pin keeps
  // meaning what it says.
  const mode = (bg ?? "theme") === "theme" ? (appThemeIsDark() ? "dark" : "light") : bg;
  if (mode === "light") {
    return {
      axesBg: cssVar("--axes-bg-light") || "#f7f7fa",
      gridColor: cssVar("--grid-line-light") || "#ccc",
      inkColor: cssVar("--ink-on-light") || "#222",
      inkDimColor: cssVar("--ink-dim-on-light") || "#555",
      isDark: false,
    };
  }
  return {
    axesBg: cssVar("--axes-bg-dark") || "#13131a",
    gridColor: cssVar("--grid-line-dark") || "#333",
    inkColor: cssVar("--ink-on-dark") || "#eee",
    inkDimColor: cssVar("--ink-dim-on-dark") || "#aaa",
    isDark: true,
  };
}

/** The colours a series' paint resolves against (`buildSeriesDefs`), read the
 *  way `buildOpts` reads them — for a live repaint that skips the rebuild. */
export function seriesColorsFor(bg?: PlotBg): SeriesColors {
  const { inkColor, inkDimColor, isDark } = resolvePlotBg(bg);
  return { accentColor: cssVar("--accent") || "#8b5cf6", inkColor, inkDimColor, isDarkBg: isDark };
}

/** Decimal places needed for a value's MANTISSA (sci/eng modes) so that two
 *  ticks `incr` apart in the SAME decade never format to the same digits —
 *  `incr` is rescaled into the mantissa's own units (divided by the same
 *  `10^exp` the value itself is) before flooring via `decimalsForIncrement`. */
function mantissaDecimalFloor(incr: number, exp: number): number {
  return incr > 0 ? decimalsForIncrement(incr / pow10(exp)) : 0;
}

/** Engineering notation: mantissa in [1, 1000), exponent a multiple of 3
 *  (e.g. `1.2e-3`, `12.3e-6`, `500e-6`) — matches `sci` mode's plain
 *  `toExponential`-family string style (no rich ×10^n markup; see the
 *  BuildOptsArgs doc for why the rich-text axis pipeline isn't coupled in
 *  here). `v === 0` has no meaningful exponent, so it renders bare "0"
 *  rather than e.g. "0e+0". A mantissa that rounds up to >= 1000 (e.g.
 *  999.9996 at 0 mantissa decimals) bumps the exponent by 3 and re-divides,
 *  keeping the mantissa in-range. */
function formatEng(v: number, digits: number, incr: number): string {
  if (v === 0) return "0";
  const sign = v < 0 ? "-" : "";
  const av = Math.abs(v);
  let exp = Math.floor(Math.floor(Math.log10(av)) / 3) * 3;
  const d = Math.max(digits, mantissaDecimalFloor(incr, exp));
  let mantissa = av / pow10(exp);
  let mStr = mantissa.toFixed(Math.min(20, d));
  if (Number(mStr) >= 1000) {
    exp += 3;
    mantissa = av / pow10(exp);
    mStr = mantissa.toFixed(Math.min(20, d));
  }
  return stripNegZero(`${sign}${mStr}e${exp >= 0 ? "+" : ""}${exp}`);
}

/** uPlot `tzDate` pinning calendar tick placement to UTC: return a Date whose
 *  LOCAL accessors (which uPlot uses to find day/month/year boundaries) read
 *  the UTC field values. `getTimezoneOffset` is evaluated at that instant, so
 *  DST is handled per timestamp. */
export function utcTzDate(ts: number): Date {
  const at = new Date(ts * 1_000);
  return new Date(at.getTime() + at.getTimezoneOffset() * 60_000);
}

/** Build a uPlot axis `values` formatter for a tick mode. `auto` no longer
 *  defers to uPlot's own formatter (see `autoTickValues`'s doc for why);
 *  `fixed`/`sci`/`eng` each floor their configured `digits` at what the
 *  tick increment (`splitsIncrement`) needs — not sci/eng on log decades, whose
 *  mantissa is always 1 — so a dense axis never repeats a label. */
/** A right axis stands beside the X axis' last number: that number (monospace) is padded with as many no-break spaces as it has
 *  characters, which turns it inward (its right edge lands on the plot's edge) instead of touching the right axis' first number. */
export function turnEndIn(f: TickValues): TickValues {
  return (u, sp, ...rest) => {
    const max = u.scales.x.max ?? NaN;
    return f(u, sp, ...rest).map((t, i) => (typeof t === "string" && t.length > 1 && sp[i]! >= max - 1e-9 * (Math.abs(max) + 1) ? t + " ".repeat(t.length) : t));
  };
}

/** A date / time / datetime tick mode (`TickMode`). */
const isDateMode = (mode?: string): mode is "date" | "time" | "datetime" => /date|time/.test(mode ?? "");

export function tickFormatter(fmt?: AxisFormat, scale: AxisScale = "linear", factor = true): TickValues {
  const mode = fmt?.mode ?? "auto";
  if (mode === "auto") {
    if (scale !== "linear") return scale === "log" ? autoLogTickValues : autoUnpadded;
    return factor && autoMultiplierAllowed(fmt) ? autoTickValues : autoPlainValues; // UX audit 8 #8: ×10ⁿ
  }
  if (isDateMode(mode)) {
    // A value past the range of a Date (a physics or epoch-ms axis given a date format) or NaN reads blank (`iso`), as in the export.
    return (_u, splits) => dateTickTexts(splits.map((v) => (v == null ? NaN : v)), mode);
  }
  const digits = fmt ? Math.max(0, Math.min(20, Math.round(fmt.digits))) : 2;
  const mantissaIncr = (splits: number[], foundIncr: number) =>
    scale === "log" && spansDecade(splits) ? 0 : splitsIncrement(splits, foundIncr);
  if (mode === "sci") {
    return (_u, splits, _axisIdx, _foundSpace, foundIncr) => {
      const incr = mantissaIncr(splits, foundIncr);
      return splits.map((v) => {
        if (v == null) return null;
        const exp = v === 0 ? 0 : Math.floor(Math.log10(Math.abs(v)));
        const d = Math.max(digits, mantissaDecimalFloor(incr, exp));
        return stripNegZero(v.toExponential(Math.min(20, d)));
      });
    };
  }
  if (mode === "eng") {
    return (_u, splits, _axisIdx, _foundSpace, foundIncr) => {
      const incr = mantissaIncr(splits, foundIncr);
      return splits.map((v) => (v == null ? null : formatEng(v, digits, incr)));
    };
  }
  // fixed
  return (_u, splits, _axisIdx, _foundSpace, foundIncr) => {
    const incr = splitsIncrement(splits, foundIncr);
    const d = Math.max(digits, decimalsForIncrement(incr));
    return splits.map((v) => (v == null ? null : stripNegZero(v.toFixed(Math.min(20, d)))));
  };
}

/** A "nice" linear tick step (1/2/5 × 10^n) for a span with no decoded Origin
 *  increment to anchor to — the classic tick-step heuristic, aiming for
 *  roughly `targetTicks` ticks across the span. Used by `fixedLogAxisSplits`
 *  for the sub-decade case when `step` is undecoded. */
export function niceLinearStep(span: number, targetTicks = 5): number {
  if (!(span > 0)) return 1;
  const raw = span / Math.max(1, targetTicks);
  const mag = pow10(Math.floor(Math.log10(raw)));
  const residual = raw / mag;
  const nice = residual < 1.5 ? 1 : residual < 3 ? 2 : residual < 7 ? 5 : 10;
  return nice * mag;
}

/** Major ticks for a fixed linear Origin axis. Origin stores the increment
 * independently of the range; ticks land on integer multiples of that
 * increment inside the visible bounds (for example -7000..7000 by 2000 ->
 * -6000,-4000,...,6000). Invalid/inverted inputs fail closed. */
export function fixedLinearAxisSplits(min: number, max: number, step: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(step)
      || !(max > min) || !(step > 0)) return [];
  const EPS = 1e-9;
  const n0 = Math.ceil(min / step - EPS);
  const n1 = Math.floor(max / step + EPS);
  // A corrupt decode must not lock the UI by allocating millions of ticks.
  // Returning no custom splits lets uPlot keep its safe default behavior.
  if (n1 - n0 + 1 > 1000) return [];
  const out: number[] = [];
  for (let n = n0; n <= n1; n++) out.push(cleanStepValue(n * step));
  return out;
}

/** Undo float noise from `n * step` accumulation (e.g. `0.1 * 8` reading as
 *  `0.7999999999999999`) so a generated tick prints as the clean decimal it
 *  is meant to be. Ticks are display values, not analysis inputs, so this
 *  precision is more than enough. */
function cleanStepValue(v: number): number {
  return Number(v.toPrecision(12));
}

/** Log-axis tick positions for a FIXED [min, max] range — an applied Origin
 *  figure's saved axis bounds, or a hand-typed Inspector AxisLimits range.
 *  Supplied as uPlot's `axis.splits` OVERRIDE (see `buildOpts`) so it never
 *  falls through to uPlot's own internal log-splits generator, which anchors
 *  its first tick at the raw (unrounded) scaleMin — correct for an
 *  autoscaled range (`rangeLog` rounds the bounds to a decade first), but
 *  wrong for a FIXED range, whose bounds are whatever the figure/user typed
 *  (e.g. Origin's real sub-decade views "Graph50"/"Graph52" in PNR.opj:
 *  y in [0.7139, 1.2732] and [0.9772, 1.2916]) — the plot-fidelity bug this
 *  fixes (ticks like [0.7139, 0.8, 0.9, 1] instead of [0.8, 0.9, 1, 1.1, 1.2]).
 *
 *  - Span ≥ 1 decade: 1–9 subdivisions within every decade. The axis label
 *    filter below keeps text only at powers of ten; the other splits draw
 *    Origin-style minor ticks and grid subdivisions.
 *  - Span < 1 decade: ticks stepped arithmetically in LINEAR y-space. `step`
 *    (Origin's decoded major-tick increment) is a LINEAR increment on a log
 *    axis, not a log10/decade multiplier — verified against PNR.opj's
 *    Graph50 (step 0.1 -> ticks 0.8/0.9/1.0/1.1/1.2) and Graph52 (step 0.05).
 *    No decoded step -> `niceLinearStep` picks one.
 *
 *  Degenerate ranges (non-positive, or inverted/zero-width) return `[]`
 *  (uPlot draws the axis line with no ticks rather than garbage). */
export function fixedLogAxisSplits(min: number, max: number, step?: number | null): number[] {
  if (!(min > 0) || !(max > min)) return [];
  const EPS = 1e-9;
  const decades = Math.log10(max / min);
  if (decades >= 1 - EPS) {
    const lo = Math.floor(Math.log10(min) + EPS);
    const hi = Math.ceil(Math.log10(max) - EPS);
    const out: number[] = [];
    for (let k = lo; k <= hi; k++) {
      // pow10, not Math.pow: decade ticks must be the EXACT double for 10^k
      // on every platform (V8's pow drifts on some builds — the CI-only
      // 9.999999999999999e-6 failure of 2026-07-10).
      const decade = pow10(k);
      for (let m = 1; m <= 9; m++) {
        const v = m * decade;
        if (v >= min * (1 - EPS) && v <= max * (1 + EPS)) out.push(v);
      }
    }
    return out;
  }
  return fixedLinearAxisSplits(min, max, step && step > 0 ? step : niceLinearStep(max - min));
}

// ── Reciprocal (1/x) scale — MAIN #12, Arrhenius-style plots ────────────────
//
// uPlot has no built-in reciprocal distribution; its custom-scale mechanism
// (`scales.<key>.distr: 100` + `fwd`/`bwd` transform callbacks — the
// `Scale.Distr.Custom` value in uplot's own types) is the sanctioned hook for
// exactly this (see the doc on `Scale.fwd`/`Scale.bwd`). `fwd` maps a DATA
// value to the internal linear-positioning space uPlot pixel-interpolates in
// (`pct = (fwd(val) - fwd(scaleMin)) / (fwd(scaleMax) - fwd(scaleMin))`);
// `bwd` is its inverse, used for `posToVal` (cursor/rubber-band) and value
// readback. 1/x is its own inverse (f(f(x)) = x for x != 0), so ONE function
// serves both roles — verified against uplot's source: `getValPct` computes
// `pct` from `fwd` alone and is affine in `fwd(val)`, so it stays correctly
// monotonic (low DATA value at the low-pct/left edge, same left-to-right
// ordering as linear/log) even though `1/x` itself is a DECREASING function
// on x>0 — the endpoints just aren't evenly spaced in between, which is
// exactly the desired Arrhenius-plot effect (tick density piles up at one
// end). This is why `scale.min`/`scale.max` stay plain data-space extents,
// same as any other axis: no separate "reciprocal range" convention needed.

/** The reciprocal transform: `fwd` AND `bwd` for a uPlot `distr: 100` scale
 *  (self-inverse). Non-positive input degrades gracefully to `NaN` (uPlot /
 *  the browser canvas simply skip a NaN pixel position) rather than `Infinity`
 *  — the SAME domain restriction the log scale already has (see
 *  `fullXExtents`/`fullYExtents`'s `log && v <= 0` guard, reused verbatim for
 *  `reciprocal`): physically this covers the Arrhenius case (T in Kelvin is
 *  always positive) without needing to reason about a pole-in-range sign
 *  flip for data that legitimately straddles zero. */
export function reciprocalTransform(v: number): number {
  return v > 0 ? 1 / v : NaN;
}

/** Reciprocal-axis tick positions for a `[min, max]` data-space range: pick
 *  "nice" round values EVENLY SPACED IN 1/x SPACE (mirroring
 *  `fixedLogAxisSplits`'s decade/step logic, but for the reciprocal
 *  transform), then map each back to its ORIGINAL x value — so the ticks
 *  render at reciprocal-spaced pixel positions while the LABEL reads the
 *  natural variable (e.g. T in Kelvin), matching Origin's "Reciprocal" axis
 *  type convention referenced in the task brief. `targetTicks` is the same
 *  "aim for about N ticks" knob `niceLinearStep` takes. Degenerate ranges
 *  (non-positive, or inverted/zero-width — same domain as `fixedLogAxisSplits`)
 *  return `[]`. */
export function reciprocalAxisSplits(min: number, max: number, targetTicks = 5): number[] {
  if (!(min > 0) || !(max > min)) return [];
  const rLo = reciprocalTransform(max); // smaller x -> larger 1/x
  const rHi = reciprocalTransform(min);
  if (!(rHi > rLo)) return [min, max];
  const EPS = 1e-9;
  // An exact-zero 1/x tick maps to NaN (1/0 is undefined) and fails the range test.
  return fixedLinearAxisSplits(rLo, rHi, niceLinearStep(rHi - rLo, targetTicks))
    .map((r) => cleanStepValue(reciprocalTransform(r)))
    .filter((v) => v >= min * (1 - EPS) && v <= max * (1 + EPS))
    .sort((a, b) => a - b);
}

export interface BuildOptsArgs extends GestureHandlers { // onLasso / onPick: the click-gesture tools' callbacks
  /** A framed page builds `width` x `height` as the PLOT area (its bands come after): the room of the x and y titles, px (`axisTitleFit.planAxisTitles`). */
  titleRooms?: readonly [number, number];
  width: number; pageInk?: string; // pageInk: the axis text's ink on a page colour of its own (lib/pageInk); absent = the plot background's
  height: number;
  /** Axis scale (MAIN #12 — linear/log/reciprocal), replacing the old
   *  `yLog`/`xLog` booleans as the source of truth. `"reciprocal"` positions
   *  by 1/value (uPlot custom `distr: 100`) with tick labels in the original
   *  data units — see `reciprocalTransform`/`reciprocalAxisSplits` above. */
  yScale: AxisScale;
  xScale: AxisScale;
  tool: PlotTool;
  onReadout: (r: Readout | null) => void;
  /** In `region` tool: the drag's x edges (unordered); y0/y1 too past
   *  `MIN_BOX_HEIGHT_PX` (2-D box, GAP #96/#20). Baseline's region fit. */
  onRegionSelect?: (x0: number, x1: number, y0?: number, y1?: number) => void;
  /** #50 plot-brush: drag-end x-band edges for the "select" tool; a 2-D box
   *  (gap audit 3 N2) also carries its y edges on the box's axis. */
  onRangeSelect?: (x0: number, x1: number, y?: [number, number], y2?: [number, number]) => void;
  /** In `measure` tool: called with the live Δx/Δy/slope while dragging the
   *  two-point ruler (null when the ruler is cleared). */
  onMeasure?: (m: Measurement | null) => void;
  /** In `stats` tool: called with the live per-series summary stats over the
   *  dragged x-band (null when the band is empty / zero-width). */
  onStats?: (s: RegionStats | null) => void;
  /** Committed integral region (drawn persistently until cleared / dataset change). */
  integral?: { xlo: number; xhi: number; area: number } | null;
  /** In `integ` tool: commit the trapezoidal area over a completed drag. */
  onIntegrate?: (r: { xlo: number; xhi: number; area: number }) => void;
  /** Committed peak/FWHM result (drawn persistently until cleared / dataset change). */
  fwhmResult?: FwhmResult | null;
  /** In `fwhm` tool: commit the peak + FWHM estimate over a completed drag. */
  onFwhm?: (r: FwhmResult) => void;
  /** Quick-fit gadget (#33) ROI band, in data coords (null = none committed
   *  yet). Persists across draws while the `qfit` tool is active; the tool
   *  clears it (and the fit overlay/chip) on tool switch — see PlotStage. */
  qfitRoi?: [number, number] | null;
  /** In `qfit` tool: fires on every create/move/resize of the ROI band (data
   *  coords; null = a sub-6px drag cleared it). The caller debounces the
   *  actual re-fit request — see the store's `setQfitRoi`. */
  onRoiChange?: (roi: [number, number] | null) => void;
  /** ROI gadget family (#34): which gadget is selected on the chip. When
   *  `"cursors"`, the `qfit` tool swaps its plugin from the ROI band
   *  (quickFitPlugin) to the paired-cursors drag (gadgetCursorsPlugin) — the
   *  rest of the modes (fit/integrate/stats/differentiate/fft) all share the
   *  same ROI band, only what the store computes from it differs. */
  gadgetMode?: GadgetMode;
  /** Cursors-mode positions, in data coords (null = none placed yet). */
  gadgetCursors?: [number, number] | null;
  /** In `qfit` tool + cursors mode: fires on every create/move of a cursor. */
  onCursorsChange?: (c: [number, number] | null) => void;
  /** Peak-workshop click-on-plot marker editing (interaction item 5): non-null
   *  while Peak analyzer step ② or the Peaks panel's edit mode is live (see
   *  PlotStage's legacy-named `peakWizardEdit` store read). Independent of
   *  `tool` — like wheelZoom, it composes with whatever tool is active; only
   *  a plain (non-drag) click over the plot acts. */
  peakWizardEdit?: {
    markers: PeakMarkerCandidate[];
    onAdd: (x: number) => void;
    onRemove: (index: number) => void;
  } | null;
  /** Anchor-point baseline editing (GOTO #2): non-null only while the
   *  Baseline workshop's "Anchor points" method is live (see PlotStage's
   *  `baselineAnchorEdit` store read). Composes with any tool like
   *  peakWizardEdit — plain clicks add/remove anchors, dragging a marker
   *  moves it (capture-phase beats box-zoom for that gesture only).
   *  `getAnchors` is a live getter, not a snapshot (MAIN #8f): the plugin
   *  pulls the current list per event/draw so anchor edits don't need a
   *  rebuild of this opts object or the uPlot instance. */
  anchorEdit?: {
    getAnchors: () => readonly AnchorPoint[];
    onAdd: (x: number, y: number) => void;
    onMove: (index: number, x: number, y: number) => void;
    onRemove: (index: number) => void;
  } | null;
  /** Explicit axis ranges (null = uPlot autoscale). Fix the axis Origin-style. */
  xLim?: [number, number] | null;
  yLim?: [number, number] | null;
  xReversed?: boolean; // x high-to-low: uPlot dir -1 (cursor/posToVal/zoom honour it)
  exchangeXY?: boolean; // Plot > Exchange X-Y axes: the layer turns on its side (lib/uplotOrient.ts)
  waterfallFill?: boolean; // fill under each curve in the plot background (lib/waterfallFill.ts)
  /** Secondary (right) Y axis: explicit range + scale. An applied Origin
   *  double-Y figure carries layer 2's own axis state here; null/undefined =
   *  autoscale / inherit yScale (the pre-2026-07-06 behaviour). */
  y2Lim?: [number, number] | null;
  /** A Y break's data extent when panels share one y (x-break panels): sizes every panel's gap alike. */ yBreakExtent?: [number, number] | null;
  /** false: no Y break marks here (an inner x-break panel; Origin marks the outer y axis only). */ yBreakMarks?: boolean;
  /** The panels' data when x-break panels share one y: what the Y break's cut-value note reads (outer panel only). */ yBreakParts?: readonly CutPart[];
  y2Scale?: AxisScale | null;
  /** Reference lines to draw at fixed X/Y values. */
  refLines?: RefLine[];
  /** Commit a dragged reference line's new value (zoom/cursor tools only — the
   *  pan/measure/region tools own the drag gesture, so dragging is disabled). */
  onRefLineMove?: (id: string, value: number) => void;
  /** Text annotations pinned at data coordinates. */
  annotations?: Annotation[];
  /** Pointer-tool direct manipulation (MAIN #18): select/drag-move/corner-
   *  resize/double-click-edit/right-click-menu for `annotations`. Non-null
   *  only while the pointer tool is active — see `PlotStage`'s
   *  `useAnnotationEdit` hook, which supplies it. Unlike `anchorEdit`'s
   *  live-getter bridge (baseline anchors churn every animation frame during
   *  a fit preview), an annotation edit is a rare, discrete gesture — a
   *  plain commit-once callback bridge is enough: the store commit rebuilds
   *  this uPlot instance once per GESTURE (same as `onRefLineMove` already
   *  does), never once per pixel (the plugin's own live-drag override in
   *  `annotationPlugin` handles that). */
  annotationEdit?: Omit<AnnotationEditOpts, "interactive"> | null;
  /** Drag-to-reposition the axis titles (pointer tool). Offsets + commit
   *  callbacks; only wired when the tool is "pointer". */
  axisLabelEdit?: AxisLabelEditOpts | null;
  /** Drawn shapes (MAIN #27: arrow/line/rect/ellipse). */
  shapes?: Shape[];
  /** Pointer-tool direct manipulation for `shapes` — same "non-null only in
   *  pointer mode" convention as `annotationEdit` above (see
   *  `useShapeEdit`, which supplies it). */
  shapeEdit?: ShapePluginArgs["edit"];
  /** Drag-to-draw a NEW shape (MAIN #27's dock flyout / Insert menu) —
   *  independent of `tool`/pointer mode, composes like peakWizardEdit/
   *  anchorEdit (see `useShapeDraw`, which supplies it). */
  shapeDraw?: ShapePluginArgs["draw"];
  /** Filled region bands (Origin Rect* shades, decode-plan #41), drawn
   *  translucently behind the grid/data by regionShadePlugin. */
  regionShades?: RegionShade[];
  /** Per-display-series style overrides, aligned 1:1 with `payload.series`
   *  (undefined entries — e.g. overlays — keep the defaults). */
  seriesStyles?: (SeriesStyle | undefined)[];
  /** P3.3 auto dash/marker cycle (`lib/seriesStyleCycle.ts`): the DISPLAY
   *  POSITION of each series, or `null`/absent to draw exactly what this
   *  builder drew before the cycle existed. Absent is the default on purpose —
   *  a render path cycles only once someone has wired an export that renders
   *  the same dash/glyph for the same series, so a NEW caller is uncycled until
   *  it does. Three of this builder's eight call sites pass one: a PLOT WINDOW's
   *  plain XY overlay (focused or background, via `useStageSeriesCycle`, paired
   *  with `figureSpec.ts`), its inset, and the spatial cells (paired with
   *  `spatialPageExport.ts`). The other five, and a snapshot window (whose frozen
   *  bundle carries RESOLVED styles), pass nothing — table in P3.3. */
  seriesCycle?: SeriesCycle;
  /** Dataset-channel index for each plotted display-series (`usePlotPayload`'s
   *  `plotted` array — the same space `SeriesStyle.fill`'s `vs` and `colorBy`
   *  are expressed in). Only needed to resolve a `fill: {vs: channel}`
   *  override to the OTHER series' display position (see
   *  `uplotFill.resolveFillBands`); undefined = no bands resolved. */
  plotted?: number[];
  /** Per-display-series display-name overrides (legend rename), aligned 1:1 with
   *  `payload.series` (undefined entries keep the dataset's own label + unit). */
  seriesLabels?: (string | undefined)[];
  /** Error-bar magnitudes keyed by uPlot data-column index (1-based). Draws
   *  vertical y±e whiskers for the mapped plotted series. */
  errorBars?: Map<number, (number | null)[]>;
  /** MAIN #36: asymmetric and/or X error spans. Drawn INSTEAD of
   *  `errorBars` for the columns it covers — running both would double-draw
   *  the same whisker at a different thickness. */
  errorSpans?: Map<number, ErrorSpan[]>;
  /** Colour-mapped-scatter specs (MAIN #14), keyed by uPlot data-column index
   *  (1-based) — see `colorscatter.buildColorByColumns`. A series present here
   *  has its native line/points hidden; `colorScatterPlugin` draws it instead. */
  colorByColumns?: Map<number, ColorScatterSpec>;
  /** Per-display-series visibility (aligned 1:1 with `payload.series`); `true`
   *  hides that series (interactive legend). Undefined = all visible. */
  hidden?: boolean[];
  /** Axis tick number formats (auto = uPlot default). y2Fmt null/undefined
   *  inherits yFmt (the compatibility default — see store/useApp.ts's
   *  y2Fmt doc); an explicit y2Fmt formats the secondary axis independently. */
  xFmt?: AxisFormat;
  yFmt?: AxisFormat;
  y2Fmt?: AxisFormat | null;
  /** Draw grid lines (default true). */
  showGrid?: boolean;
  /** Base axis tick/label font size in px (publication template; default 12
   *  as of item 2, 2026-07-09 — was 11). The axis TITLE renders 2px larger
   *  still; see `buildOpts`'s `titlePx`. */
  fontSize?: number;
  /** Default series stroke width when no per-series override (template; default 1.5). */
  baseLineWidth?: number;
  /** Default trace shape for series without an explicit per-series style
   *  (Preferences ▸ Plot ▸ Default trace): "Line" | "Line + markers" | "Scatter"
   *  | "Step". Per-series overrides still win. */
  defaultTrace?: DefaultTrace;
  /** Enable wheel-to-zoom over the plot (Preferences ▸ Interaction ▸ Mouse wheel). */
  wheelZoom?: boolean;
  /** Completed box-zoom/pan/wheel gesture, coalesced to one view-history step. */
  onViewChange?: (before: PlotViewBounds, after: PlotViewBounds) => void;
  /** Stepped ("post") path builder (uPlot.paths.stepped) — used for the
   *  "Step" default trace preference AND as the fallback for a per-series
   *  `SeriesStyle.step: "post"` (GAP_PLOTTYPES "step" mark) override.
   *  Supplied by the caller so this module stays free of the uPlot *runtime*
   *  (a value import would pull uPlot's matchMedia init into headless tests). */
  steppedPaths?: uPlot.Series.PathBuilder;
  /** Stepped "pre"/"mid" path builders — the other two `SeriesStyle.step`
   *  alignments (GAP_PLOTTYPES). Sibling of `steppedPaths`, same runtime-free
   *  reason for being caller-supplied (see `lib/uplotPaths.ts`). */
  steppedPathsPre?: uPlot.Series.PathBuilder;
  steppedPathsMid?: uPlot.Series.PathBuilder;
  /** Linear/points path builders (uPlot.paths.linear() / .points()), supplied by
   *  the caller for the same runtime-free reason as `steppedPaths`. Used when x
   *  is non-monotonic (hysteresis loops, swept-back scans): uPlot derives its
   *  drawn index window from a binary search over x that assumes ascending
   *  order, so a loop collapses to a sliver — one visible point. These builders
   *  get wrapped to ignore the window and draw every point in acquisition
   *  order, which renders the loop the way the instrument swept it. */
  linearPaths?: uPlot.Series.PathBuilder;
  pointsPaths?: uPlot.Series.Points.PathBuilder;
  /** Draw a full rectangular frame around the plot area (publication "box"). */
  axisBox?: boolean;
  /** A frame of its own round the plot area (`PlotView.plotFrame`, a cell's own frame); absent = none. */
  plotFrame?: PanelFrame;
  /** Chart title rendered above the plot (blank/undefined = none). */
  title?: string;
  /** The title's font (`PlotView.titleFont`); absent = the template's. Styled by the rich-label plugin. */
  titleFont?: AxisLabelStyle;
  /** Override the x-axis label: a non-empty string shows verbatim; blank
   *  (`""`) or `undefined` derives from the data (today's default, and the
   *  single-plot store convention — see `store/useApp.ts`'s `xAxisLabel`
   *  doc). `null` forces NO title even though data is present — the Origin-
   *  fidelity case (item B, decode-plan #36 residual — PNR.opj Graph11): a
   *  layer whose decoded `x_title` is genuinely `""` (the owner hand-deleted
   *  a redundant per-panel label in Origin) must show nothing, never a
   *  synthesized "channel (unit)" fallback. Only the spatial multi-panel
   *  path (`originFigures.resolveFigurePanels`) ever passes `null`; every
   *  other caller's plain string/undefined behaves exactly as before. */
  xAxisLabel?: string | null;
  /** Override the primary y-axis label; when set it shows even with >1 series
   *  (blank/undefined = the solo-series auto label; `null` = no title, as on a
   *  right-of-seam x-break panel, which shares panel 0's y axis). */
  yAxisLabel?: string | null;
  /** Override the secondary y-axis label (Origin double-Y apply carries layer
   *  2's decoded title here); same blank/undefined semantics as yAxisLabel. */
  y2AxisLabel?: string;
  /** Origin's decoded major-tick increment for each axis (see
   *  `fixedLogAxisSplits`'s doc) — only consulted when that axis is BOTH log
   *  AND has a fixed range (xLim/yLim/y2Lim), which is when uPlot's own
   *  decade-snapping is bypassed and this module must supply ticks itself.
   *  null/undefined = undecoded (a "nice number" step fills in instead). */
  xStep?: number | null;
  yStep?: number | null;
  y2Step?: number | null;
  /** Spatial panels: thin a decoded step to the density the panel's pixel size allows (`lib/thinFixedStep.ts`). */
  thinFixedSteps?: boolean;
  /** Y3, Y4, ... in play (gap audit 4 G11, lib/multiY.ts); the payload already tags their series. */
  yAxes?: readonly ResolvedExtraY[];
  /** This window's background override (item 18) — "theme" (default)
   *  matches today's always-dark plot canvas; "light"/"dark" pin THIS plot
   *  to a fixed background regardless of the app's theme. Resolved via
   *  `resolvePlotBg`. */
  bg?: PlotBg;
}

/** Whether `scale` requires positive-only data (log AND reciprocal share the
 *  domain restriction — see `reciprocalTransform`'s doc). */
function isPositiveOnlyScale(scale: AxisScale): boolean {
  return scale === "log" || scale === "reciprocal";
}

/** The uPlot `Scale` distribution props for one axis's scale (MAIN #12):
 *  `"log"` -> `distr: 3` (uPlot's own logarithmic distribution); `"reciprocal"`
 *  -> `distr: 100` (uPlot's custom-scale hook) + the `fwd`/`bwd` transform;
 *  `"linear"` -> `distr: 1` (uPlot's default, spelled out for clarity). */
function scaleDistrProps(
  scale: AxisScale,
): Pick<uPlot.Scale, "distr" | "fwd" | "bwd"> {
  if (scale === "log") return { distr: 3 };
  if (scale === "reciprocal") return { distr: 100, fwd: reciprocalTransform, bwd: reciprocalTransform };
  return { distr: 1 };
}

/** Whether a plot built `a` px wide and now `b` px wide draws its fitted Screen text at another size (it is built again). */
/** A title is wrapped / shrunk to its axis at BUILD time (`planAxisTitles`), so a frame that gets narrower after the build (a window docked
 *  beside another) would clip it: re-plan on each 64 px step of a size while either is small. */
export const titleStepped = (a: number, b: number): boolean => Math.min(a, b) < 420 && a >> 6 !== b >> 6;

export const fontStepped = (px: number | undefined, a: number, b: number): boolean => fitTickPx(px ?? 12, a) !== fitTickPx(px ?? 12, b);

export function buildOpts(payload: PlotPayload, given: BuildOptsArgs): uPlot.Options { // orientArgs: uplotOrient
  const base = orientArgs(given), args = marks()?.percentArgs(base, payload.series) ?? base, { width, height, yScale, xScale, tool, onReadout, xLim, yLim, refLines } = args;
  const { yFmt, y2Fmt, annotations, showGrid, onRegionSelect } = args, xFmt = dateAwareXFmt(args.xFmt, payload.xIsDate); // audit #7: auto on a date X = dates
  const yDate = dateAwareXFmt(yFmt, payload.yIsDate); // a date or time-of-day column on the left Y reads as one, as on X
  const y2Date = dateAwareXFmt(y2Fmt ?? yFmt, payload.yTimes?.[2]?.is); // ... and on Y2 (Y3+: lib/uplotMultiY.ts)
  const xAscending = xSortedFast(payload.data[0] as (number | null)[]); // false: a loop, or an x blank at either end
  // This window's EFFECTIVE background (item 18) drives both the axis/grid/
  // ink colours below AND the contrast check on literal per-series colours
  // (`resolveDrawColor`, via buildSeriesDefs) — NOT the app's global theme,
  // since a per-window override can disagree with the surrounding chrome.
  const { axesBg, gridColor, inkColor, inkDimColor, isDark } = resolvePlotBg(args.bg);
  const axisColor = args.pageInk ?? inkDimColor; // text outside the plot area on a page colour of its own (lib/pageInk)
  const accentColor = cssVar("--accent") || "#8b5cf6";
  const accentSoftColor = cssVar("--accent-soft") || "rgba(139,92,246,0.18)";
  const captureSoftColor = cssVar("--capture-soft") || "rgba(200,160,80,0.16)";
  // Owner 2026-07-09 (item 2, "up the default x/y axis legend and label
  // size"): tick-value font 11px -> 12px default (now the figure face, Arimo, the one face of every
  // plot text, the export's too). The axis TITLE
  // (e.g. "Temperature (K)") is prose, not data, so it gets the UI font
  // instead, explicitly sized (uPlot's own unstyled default was a fixed,
  // un-themed "bold 12px system-ui…" that never tracked a template's
  // fontSize at all) — 2px over the tick value so it SCALES with whichever
  // plot template is active: the screen default lands exactly on the
  // design tokens' --type-title (14px), while a compact export style
  // (APS/Nature) or a large one (Presentation/Poster) keeps its title
  // legibly bigger than its own ticks instead of a fixed size that would
  // look mismatched at those templates' more extreme fontSize choices.
  const fit = args.fontSize === PLOT_TEMPLATES[0].fontSize, tickPx = fitTickPx(args.fontSize ?? 12, fit ? width : 1e4); // the Screen text: larger by default, fitted to this plot's width (plotTemplates.fitTickPx)
  const monoFamily = FIGURE_FAMILY;
  const font = `${tickPx}px ${monoFamily}`;
  const titleRatio = fit && pageTitleRatio(args.seriesStyles); // an imported page: the title keeps its ratio to Origin's tick size (lib/originTextSize.ts)
  const titlePx = titleRatio ? Math.round(tickPx * titleRatio) : tickPx + 2 + +fit;
  const uiFamily = FIGURE_FAMILY;
  const labelFont = `${titlePx}px ${uiFamily}`;
  // X-axis label: an explicit override wins; `null` forces blank (item B —
  // an Origin layer's own DECODED-EMPTY title must never be re-synthesized);
  // blank/undefined derives "name (unit)" from the data (today's default).
  const xLabel =
    isBlankTitle(args.xAxisLabel)
      ? ""
      : args.xAxisLabel?.trim() ||
        withUnit(payload.xLabel, payload.xIsDate && payload.xUnit === "s" ? "" : payload.xUnit); // a date or clock X: "s" is no unit of its ticks
  // Resolved display label per series: an explicit rename wins, else "label (unit)".
  // a curve on a date or clock axis (Y1, Y2 or Y3+) lists no raw "s" either: the legend reads as its axis title does
  const labels = payload.series.map((s, i) => {
    const w = s.axis ?? 0;
    const bare = bareSecondsUnit(w ? payload.yTimes?.[w + 1]?.is : payload.yIsDate, s);
    return args.seriesLabels?.[i] ?? withUnit(bare.label, bare.unit);
  });
  // Y title: the override, else a solo series' legend name, else what several share.
  const soloLabel = (which: number): string | undefined => {
    if ((which === 0 && isBlankTitle(args.yAxisLabel)) || (which === 1 && isBlankTitle(args.y2AxisLabel))) return undefined;
    if (which === 0 && args.yAxisLabel?.trim()) return args.yAxisLabel.trim();
    if (which === 1 && args.y2AxisLabel?.trim()) return args.y2AxisLabel.trim();
    if (which === 0 && payload.yTitle) return payload.yTitle; // an all-histogram plot: the bar height
    const idxs = drawnOnAxis(payload.series, args.hidden, which);
    const sheets = overlaysSheets(payload.series); // a lone curve of a multi-sheet page: no sheet prefix
    // a date or clock Y1, Y2 or Y3+: the raw "s" is no unit of its ticks, as on X
    const bare = (i: number) => bareSecondsUnit(which ? payload.yTimes?.[which + 1]?.is : payload.yIsDate, payload.series[i]);
    return idxs.length === 1 ? (args.seriesLabels?.[idxs[0]] ?? withUnit(stripSheet(bare(idxs[0]).label, sheets), bare(idxs[0]).unit)) : sharedAxisTitle(idxs.map(bare), true);
  };
  const hasY2 = payload.series.some((s) => (s.axis ?? 0) === 1);

  // Rich-text labels (GOTO #5): a label with a VALID `$...$` math region
  // parses to an AST here — the single chokepoint, so EVERY plot window that
  // builds through uplotOpts (stage, snapshot/pinned, multi-panel, waterfall,
  // refl, inset) renders it. The plain uPlot label is blanked below
  // (label: "" still reserves the labelSize band) and richLabelsPlugin draws
  // the AST in that band; the DOM title is swapped in the plugin's init hook.
  // An invalid or $-free label returns null and keeps uPlot's own plain draw
  // byte-identical to before — the same literal fallback the export side
  // applies (calc/figure_labels.py).
  // Route EVERY axis title through the canvas plugin (rich AST if rich, else a
  // plain-text node) so all titles are drag-repositionable — uPlot's own plain
  // label is blanked below. A blank/absent label stays null (nothing drawn).
  // The TITLE stays a DOM element (rich only), not draggable.
  // Each axis title becomes an AST the plugin can measure/draw (rich parse, or
  // a plain-text node so plain titles are still hit-testable + draggable). The
  // plugin DRAWS a title only when it's rich OR has a drag offset — uPlot keeps
  // drawing plain, unmoved titles at their default position (zero change for
  // the common case). `label: ""` blanks uPlot's own draw for exactly the
  // plugin-drawn set.
  const off = args.axisLabelEdit?.offsets ?? {};
  const sty = args.axisLabelEdit?.styles ?? {};
  const astOf = (text: string | undefined): RichNode[] | null =>
    text && text.trim() ? (richLabelAst(text) ?? [{ kind: "text", text, italic: false }]) : null;
  const xRealRich = richLabelAst(xLabel);
  const xRich = astOf(xLabel);
  const xDrawn = !!richLabels() && (!!xRealRich || off.x !== undefined || sty.x !== undefined);
  const yLabelText = soloLabel(0);
  const yRealRich = richLabelAst(yLabelText);
  const yRich = astOf(yLabelText);
  const yDrawn = !!richLabels() && (!!yRealRich || off.y !== undefined || sty.y !== undefined);
  const y2LabelText = hasY2 ? soloLabel(1) : undefined;
  const y2Rich = hasY2 ? astOf(y2LabelText) : null;
  const y2Drawn = hasY2 && !!richLabels() && (!!richLabelAst(y2LabelText) || off.y2 !== undefined || sty.y2 !== undefined);
  const titleRich = richLabelAst(args.title?.trim());

  // labelSize is the px height/width uPlot reserves for the axis TITLE
  // (shared by x/y/y2 below) — must grow with `titlePx` so a bigger
  // template's title never clips against the plot area (item 2). Floored at
  // uPlot's own prior default (30) for the same never-shrink reason as
  // xAxisSize/yAxisSize below.
  const labelSize = Math.max(30, titlePx + 20 - 12 * +fit); // the Screen text keeps a title about 11 px clear of its ticks
  const axis = {
    stroke: axisColor,
    font,
    labelFont,
    labelSize,
    grid: showGrid === false ? { show: false } : { stroke: gridColor, width: 1 },
    ticks: { stroke: gridColor, width: 1 },
  };

  const plugins: uPlot.Plugin[] = [];
  // The tool-dock plugins below load on demand (axisExtrasHook.ts, warmed once the toolbar mounts): until
  // the chunk arrives none is pushed; the viewport rebuilds when it lands (Stage/useLazyPlotParts.ts).
  const t = toolPlugins();
  if (t && !xAscending) plugins.push(t.unsortedCursorPlugin());
  if (t && tool === "pan") plugins.push(t.panPlugin());
  if (t && tool === "cursor") plugins.push(t.readoutPlugin(onReadout, payload.yShift, payload.blockRows, payload.xStep, readoutStacks(payload.series, args.seriesStyles), payload));
  if (t && tool === "measure" && args.onMeasure) {
    plugins.push(t.measurePlugin(args.onMeasure, cssVar("--accent") || "#8b5cf6"));
  }
  if (t) plugins.push(...t.gesturePlugins(tool, args, accentColor)); // Lasso Mask and Pick points
  if (t && tool === "stats" && args.onStats) {
    plugins.push(t.statsPlugin(args.onStats, accentColor, payload.series));
  }
  // Integrate / FWHM: when the tool is active, the plugin owns the drag AND draws
  // the committed result; otherwise a draw-only instance keeps a prior result
  // shaded across tool switches (it clears only on dataset change / chip clear).
  if (t && tool === "integ") {
    plugins.push(
      t.integratePlugin(args.integral ?? null, accentColor, accentSoftColor, {
        onIntegrate: args.onIntegrate,
        interactive: true,
      }),
    );
  } else if (t && args.integral) {
    plugins.push(t.integratePlugin(args.integral, accentColor, accentSoftColor));
  }
  if (t && tool === "fwhm") {
    plugins.push(
      t.fwhmPlugin(args.fwhmResult ?? null, accentColor, captureSoftColor, {
        onFwhm: args.onFwhm,
        interactive: true,
      }),
    );
  } else if (t && args.fwhmResult) {
    plugins.push(t.fwhmPlugin(args.fwhmResult, accentColor, captureSoftColor));
  }
  // Gadget frame (#33 fit → #34 the rest): only draws/drags while its tool is active (the gadget
  // is cleared on tool switch — see PlotStage — so there is no draw-only branch). Cursors mode
  // swaps the ROI band for two draggable lines; every other mode shares the band, and the
  // curve-measurement markers (uplotGadgetMarkers) draw a measurement's rings and levels over either.
  // The gadget plugins load on demand (axisExtrasHook.ts): until the chunk arrives no frame is drawn yet.
  const g = tool === "qfit" ? gadgetPlugins() : null;
  if (g) {
    if (args.gadgetMode === "cursors" || args.gadgetMode === "interpolate") {
      plugins.push(
        g.gadgetCursorsPlugin(args.gadgetCursors ?? null, accentColor, {
          onCursorsChange: args.onCursorsChange,
          interactive: true,
        }),
      );
    } else {
      plugins.push(
        g.quickFitPlugin(args.qfitRoi ?? null, accentColor, accentSoftColor, {
          onRoiChange: args.onRoiChange,
          interactive: true,
        }),
      );
    }
    plugins.push(g.gadgetMarkersPlugin(accentColor));
  }
  const decorMod = regionDecor(), shapesMod = loadedShapes(), annMod = loadedAnnotations(); // startup chunks: null before they land, the viewport rebuilds then (useLazyPlotParts)
  if (decorMod && refLines && refLines.length > 0) {
    // Dragging in the non-gesture tools (pointer/zoom/cursor); pan/measure/
    // region own the pointer-drag, so reference lines stay static there.
    const interactive = tool === "pointer" || tool === "zoom" || tool === "cursor";
    plugins.push(decorMod.refLinePlugin(refLines, inkDimColor, { onMove: args.onRefLineMove, interactive, font, paper: axesBg }));
    // The range tools' two edge lines get grip handles and a move bar once the tool-dock chunk is in (they then drag there).
    const handles = interactive ? toolPlugins()?.rangeHandlesFor(refLines, accentColor) : undefined;
    if (handles) plugins.push(handles);
  }
  // Shapes (MAIN #27) register BETWEEN refLines and annotations: they draw
  // above series/ref-lines but below annotation TEXT (spec's z-order) since
  // plugin `draw` hooks paint in registration order, later = on top. Wired
  // whenever there's something to SHOW (existing shapes) or something to DO
  // (an active draw-new-shape mode, even with zero shapes so far).
  if (shapesMod) plugins.push(...shapesMod.shapePlugins({ shapes: args.shapes, edit: args.shapeEdit, draw: args.shapeDraw, notes: annotations }, { ink: inkColor, accent: accentColor, pointer: tool === "pointer", font, dark: isDark }));
  if (annMod && annotations && annotations.length > 0) {
    plugins.push(
      annMod.annotationPlugin(annotations, inkColor, font, {
        dark: isDark,
        interactive: tool === "pointer" && !!args.annotationEdit,
        selectColor: accentColor, paperColor: axesBg,
        selectedId: args.annotationEdit?.selectedId ?? null,
        onSelect: args.annotationEdit?.onSelect,
        onMove: args.annotationEdit?.onMove,
        onResize: args.annotationEdit?.onResize,
        onEditText: args.annotationEdit?.onEditText,
        onContextMenu: args.annotationEdit?.onContextMenu,
        onResetView: args.annotationEdit?.onResetView,
      }),
    );
  }
  if (args.regionShades && args.regionShades.length > 0) {
    plugins.push(regionShadePlugin(args.regionShades));
  }
  if (args.errorSpans && args.errorSpans.size > 0) {
    // The richer payload supersedes the legacy (vertical) one for every column
    // it gives a Y span; an X-only span leaves that column's Y bars below.
    plugins.push(errorSpansPlugin(args.errorSpans, inkDimColor, ERROR_CAP_HALF_PX));
  }
  const legacyBars = args.errorBars
    ? new Map([...args.errorBars].filter(([col]) => !args.errorSpans?.get(col)?.some((s) => s.axis === "y")))
    : undefined;
  if (legacyBars && legacyBars.size > 0) {
    plugins.push(errorBarsPlugin(legacyBars, inkDimColor, ERROR_CAP_HALF_PX));
  }
  if (decorMod && payload.series.some((s) => s.dense)) plugins.push(decorMod.denseFitPlugin()); // smooth fit curves (lib/fitDense.ts); a no-op where none is valid
  if (args.colorByColumns && args.colorByColumns.size > 0) plugins.push(colorScatterPlugin(args.colorByColumns));
  plugins.push(...(marks()?.marksPlugins(args.seriesStyles, args.colorByColumns, !!xLim, args.waterfallFill ? payload : undefined, args.plotted) ?? [])); // N5/N6 (lazy; buildSeriesDefs asks for the load)
  const box = args.axisBox && axisBoxPlugin(inkDimColor, xFmt?.top?.color);
  if (box) plugins.push(box);
  // View history is pushed BEFORE wheel-zoom so its `wheel` listener on `u.over`
  // is registered first and therefore fires first: at the event target,
  // listeners run in registration order. It must capture the PRE-zoom bounds
  // as the "before" snapshot; if wheel-zoom ran first it would already have
  // mutated the scale, so Alt+Left restored a range one wheel-tick off.
  if (args.onViewChange) plugins.push(viewHistoryPlugin(args.onViewChange));
  // Wheel-to-zoom is independent of the active tool (it's a navigation aid, not a
  // drag gesture), so it composes with any tool when the pref is on.
  if (args.wheelZoom) {
    plugins.push(wheelZoomPlugin());
  }
  // Peak-workshop click-on-plot marker editing: also tool-independent —
  // workshop-scoped, not toolbar-tool-scoped (see BuildOptsArgs.peakWizardEdit).
  if (decorMod && args.peakWizardEdit) {
    const { markers, onAdd, onRemove } = args.peakWizardEdit; plugins.push(decorMod.peakMarkerEditPlugin(markers, { onAdd, onRemove }));
  }
  // Anchor-point baseline editing (GOTO #2): also tool-independent —
  // workshop-scoped, not toolbar-tool-scoped (see BuildOptsArgs.anchorEdit).
  if (decorMod && args.anchorEdit) {
    const { getAnchors, onAdd, onMove, onRemove } = args.anchorEdit; plugins.push(decorMod.anchorEditPlugin(getAnchors, { onAdd, onMove, onRemove, color: accentColor }));
  }
  // Axis titles / title (GOTO #5). Push the plugin when it must DRAW a title
  // (rich or moved) or the DOM title is rich, OR — in the pointer tool — for
  // any title, so a plain unmoved title is still grab-testable to start a drag.
  const anyAxisLabel = !!(xRich || yRich || y2Rich);
  // The plugin is needed to DRAW (rich/moved titles or a rich DOM title), or to
  // enable dragging — but only where the drag is actually wired (`axisLabelEdit`
  // present, pointer tool). Facet panels (MultiPanelStage) pass no edit bridge,
  // so plain unmoved titles there stay on uPlot's draw with no extra plugin.
  const rl = richLabels();
  if (rl && (xDrawn || yDrawn || y2Drawn || sty.top || titleRich || args.titleFont || (tool === "pointer" && anyAxisLabel && args.axisLabelEdit))) {
    plugins.push(
      rl.richLabelsPlugin(
        { x: xRich, y: yRich, y2: y2Rich, title: titleRich },
        { px: titlePx, family: uiFamily, color: axisColor, weight: "400", titleFont: args.titleFont },
        args.axisLabelEdit ? { ...args.axisLabelEdit, sources: { x: xLabel, y: yLabelText, y2: y2LabelText } } : undefined,
        { x: xDrawn, y: yDrawn, y2: y2Drawn },
      ),
    );
  }

  // A static [min,max] tuple fixes the scale (Origin-style); omit it to autoscale.
  // time:false is CRITICAL — uPlot defaults the x scale to time mode, which
  // formats scientific x (Qz, 2θ, field) as dates ("12/31/69", ":00.040") and
  // renders blank for negative x (magnetometry field sweeps). These are physics
  // axes, never timestamps.
  // Non-monotonic x also breaks uPlot's y auto-range (it scans the same
  // collapsed index window), so supply full-scan extents. A range *function*
  // (on Y) is only consulted when no explicit scale is pending, so box/wheel zoom and
  // a fixed yLim still win; double-click reset re-ranges back to the extents.
  const y2ScaleEff: AxisScale = args.y2Scale ?? yScale;
  // Every scale's autoscale covers the drawn error bars too, as the export's (`lib/uplotErrorRange.ts`).
  const reach = errorReach(payload, args.errorBars, args.errorSpans, args.seriesStyles, zeroOffAxes(yFmt, y2Fmt, args.yAxes));
  // A row window over an ascending x ranges as any ascending plot does (the export holds only its rows): uPlot's own
  // autoscale rule (`exact`) over the drawn rows only (uPlot cannot scan past the blank first x); its x is the window's rows, unpadded.
  const windowAscending = !!payload.rowWindow && xIsAscending((payload.data[0] as (number | null)[]).filter((v) => v != null && Number.isFinite(v)));
  const loopY = (!xAscending || windowAscending) && !yLim ? fullYExtents(payload, args.hidden, 0, isPositiveOnlyScale(yScale), reach, windowAscending) : null;
  const loopY2 = !xAscending || windowAscending ? fullYExtents(payload, args.hidden, 1, isPositiveOnlyScale(y2ScaleEff), reach, windowAscending) : null;
  // …and its x auto-range collapses to a sliver for the same reason — scan the
  // x column for the true sweep width. uPlot calls X's range on a zoom too: `scannedXRange` keeps it.
  // A waterfall X-offset layout always scans (its drawn points, `fullXExtents`), as does an x
  // column whose end rows no series draws (uPlot ranges over the whole column, the export the points).
  const blank = (r: number) => payload.data.every((c, k) => !k || c[r] == null);
  const loopX = (!xAscending || payload.blockRows || blank(0) || blank(payload.data[0].length - 1)) && !xLim
    ? fullXExtents(withXBarRows(payload, reach, args.hidden), args.hidden, isPositiveOnlyScale(xScale), windowAscending)
    : null;
  const scales: uPlot.Scales = {
    x: {
      time: isDateMode(xFmt?.mode),
      dir: args.xReversed ? -1 : 1, ...scaleDistrProps(xScale),
      ...(xLim ? fixedXScale(xLim, !!args.xReversed) : payload.xCategories && !reach?.some((e) => e.on === "x") ? { range: categoryPadRange() } : loopX ? { range: scannedXRange(loopX) } : errorRange(reach, "x", isPositiveOnlyScale(xScale))),
    },
    y: {
      time: isDateMode(yDate?.mode),
      ...scaleDistrProps(yScale),
      ...(yLim ? fixedYScale(yLim) : loopY ? { range: () => loopY } : errorRange(reach, 0, isPositiveOnlyScale(yScale))),
    },
  };
  const turned = isTurned(args.seriesStyles, args.exchangeXY); // an axis' band is sized for the side it will stand on
  // A categorical x-axis (gap #20) overrides a numeric xFmt: the plotted
  // x values are ordinal positions, not physical quantities, so a fixed/sci
  // number format would show "1.0"/"2.0" instead of the real category names.
  const xCat = payload.xCategories ? categoricalXAxis(payload.xCategories, payload.xCategoryBase ?? 0, tickPx, false, turned ? height - 80 : 0) : clockAxis()?.(xFmt, xScale, args.xStep, tickPx); // a clock X: lib/clockTicks.ts
  const xValues = xCat ? xCat.values : tickFormatter(xFmt, xScale);
  const yCat = payload.yCategories ? categoricalXAxis(payload.yCategories, 0, tickPx, true) : null; // P6: a category Y
  const yValues = yCat ? yCat.values : tickFormatter(yDate, yScale); // a time-of-day Y reads as a clock through the axis extras (lib/axisExtras.ts)
  // y2Fmt null/undefined inherits yFmt (compatibility default — see the
  // BuildOptsArgs doc), but formatting still resolves against y2's OWN
  // scale. In particular, an auto-format linear primary axis plus a log y2
  // needs decade labels rather than inheriting y's linear formatter.
  const y2Cat = payload.y2Categories ? categoricalXAxis(payload.y2Categories, 0, tickPx, true) : null; // item 54: a category Y2
  const y2Values = y2Cat ? y2Cat.values : tickFormatter(y2Date, y2ScaleEff);
  const factorAxes = ([[0, "x", xValues], [1, "y", yValues], [2, "y2", hasY2 && y2Values]] as const).filter((a) => a[2] === autoTickValues).map(([i, k]) => [i, k] as const);
  // A FIXED range (xLim/yLim/y2Lim — an applied Origin figure or a hand-typed
  // Inspector AxisLimits value) bypasses uPlot's own rangeLog decade-snapping
  // on a log axis, so supply our own splits generator there (see
  // fixedLogAxisSplits's doc for why + the sub-decade Origin-step behaviour).
  // Autoscaled log axes use the same generator so their 2–9 subdivisions
  // match fixed Origin axes after rangeLog rounds the bounds. A
  // reciprocal axis has NO built-in uPlot locator at all (unlike log's
  // rangeLog-anchored logAxisSplits) — supply reciprocalAxisSplits
  // UNCONDITIONALLY (fixed range or autoscaled), or uPlot falls through to
  // its generic linear numAxisSplits, which spaces ticks evenly in RAW x —
  // wrong for this scale (see reciprocalAxisSplits's doc).
  const splitsFor = (
    scale: AxisScale,
    lim: [number, number] | null | undefined,
    signedStep: number | null | undefined,
    date = false,
  ): uPlot.Axis.Splits | undefined => {
    const step = signedStep == null ? signedStep : Math.abs(signedStep); // a reversed Origin axis stores a negative step
    if (date && scale === "linear" && !(step != null && step > 0 && lim)) return dateAxisSplits; // a date axis starts at its From value (lib/dateAxisSplits.ts)
    if (scale === "reciprocal") {
      return (_u: uPlot, _axisIdx: number, scaleMin: number, scaleMax: number): number[] =>
        reciprocalAxisSplits(scaleMin, scaleMax);
    }
    if (scale === "linear" && lim && step != null && step > 0) {
      return (_u: uPlot, _axisIdx: number, scaleMin: number, scaleMax: number, foundIncr?: number): number[] =>
        fixedLinearAxisSplits(scaleMin, scaleMax, args.thinFixedSteps ? thinnedStep(step, foundIncr) : step);
    }
    return scale === "log"
      ? (u: uPlot, axisIdx: number, scaleMin: number, scaleMax: number): number[] =>
          logGridSplits(u, axisIdx, fixedLogAxisSplits(scaleMin, scaleMax, step ?? null))
      : undefined;
  };
  // The automatic Y density (lib/uplotRightPad.ts) on a linear, numeric axis only.
  const ySpace = (scale: AxisScale, fmt?: AxisFormat) => (scale === "linear" && !isDateMode(fmt?.mode) ? { space: yTickSpace(tickPx) } : {});
  const xSplits = xCat?.splits ?? splitsFor(xScale, xLim, args.xStep, !!scales.x.time);
  const ySplits = yCat?.splits ?? splitsFor(yScale, yLim, args.yStep, !!scales.y!.time);
  // Tick-area `size` (excludes the label, see uPlot's doc) scales with the
  // tick font too — x is a single text line (height-bound, uPlot's own
  // default 50 already has headroom for the +1px bump) so only a small
  // bump; y must additionally fit WIDER digit strings at the bigger font,
  // hence the larger bump (item 2's "must grow with the font" clause). The
  // `Math.max` floors both at the PRE-item-2 widths (uPlot's own 50 for x;
  // our prior flat 60 for y) so a smaller publication template (APS/Nature,
  // fontSize 9) never shrinks below what already rendered fine — this only
  // grows room for a bigger font, never takes it away.
  const xAxisSize = Math.max(50, tickPx + 42) - 20 * +fit;
  // Y-axis tick-value band: MEASURED from the drawn tick strings (lib/uplotAxisSize.ts).
  const yAxisSize = measuredYAxisSize(tickPx, font, 1, fit);
  const axes: uPlot.Axis[] = [
    {
      ...axis,
      size: turned ? yAxisSize : xCat && "extra" in xCat && xCat.extra ? (u: uPlot) => xAxisSize + xCat.extra!(u) : xAxisSize,
      ...(xCat && "rotate" in xCat && xCat.rotate ? { rotate: xCat.rotate } : {}),
      // Blank uPlot's own draw only when the plugin draws this title (rich or
      // moved); the labelSize band stays reserved either way.
      label: xDrawn ? "" : args.xAxisLabel === BLANK_TITLE ? undefined : clipAxisTitle(xLabel), // a hidden title gives its band to the plot (null keeps the panels' blank band)
      ...(xValues ? { values: hasY2 && !xCat ? turnEndIn(xValues) : xValues } : {}),
      ...(xSplits ? { splits: xSplits } : {}),
      ...scaleFilter(xScale),
      ...(xCat && "px" in xCat ? { font: `${xCat.px}px ${monoFamily}` } : {}),
      ...(xCat ? { space: xCat.space } : xScale === "linear" ? { space: xTickSpace(tickPx, !scales.x.time) } : {}),
    },
    {
      ...axis,
      size: turned ? xAxisSize : yAxisSize,
      label: yDrawn ? "" : clipAxisTitle(yLabelText),
      ...(yValues ? { values: yValues } : {}),
      ...(ySplits ? { splits: ySplits } : {}),
      ...scaleFilter(yScale),
      ...(yCat ? { space: yCat.space } : ySpace(yScale, yDate)),
    },
  ];
  if (hasY2) {
    const y2Lim = args.y2Lim ?? null;
    scales.y2 = {
      ...scaleDistrProps(y2ScaleEff),
      time: isDateMode(y2Date?.mode),
      ...(y2Lim ? fixedYScale(y2Lim) : loopY2 ? { range: () => loopY2 } : emptyLogRange(errorRange(reach, 1, isPositiveOnlyScale(y2ScaleEff)), y2ScaleEff)),
    };
    const y2Splits = y2Cat?.splits ?? splitsFor(y2ScaleEff, y2Lim, args.y2Step, !!scales.y2.time);
    // Secondary axis on the right; hide its grid so the two grids don't overlap.
    axes.push({
      ...axis,
      scale: "y2",
      side: 1,
      size: turned ? xAxisSize : yAxisSize,
      label: y2Drawn ? "" : clipAxisTitle(y2LabelText),
      grid: { show: false },
      ...(y2Values ? { values: y2Values } : {}),
      ...(y2Splits ? { splits: y2Splits } : {}),
      ...scaleFilter(y2ScaleEff),
      ...(y2Cat ? { space: y2Cat.space } : ySpace(y2ScaleEff, y2Date)),
    });
  }
  // The extras' per-axis lists follow `axes`; Y3+ (lib/uplotMultiY.ts) drops Y2's slot when it has none and appends its own.
  const look: [unknown[], unknown[], unknown[], unknown[]] = [[xFmt, yDate, y2Date], [xScale, yScale, y2ScaleEff], [!!xLim, !!yLim, !!args.y2Lim], [args.xStep, args.yStep, args.y2Step]];
  const fitSlots = args.yAxes?.length ? extraYAxesPusher()?.(scales, axes, args.yAxes, { axis, payload, hidden: args.hidden, reach, scan: !xAscending, values: (f, s) => tickFormatter(f, s, false), splits: splitsFor, space: yTickSpace(tickPx), tick: tickPx, distr: scaleDistrProps, label: soloLabel, look }) : undefined;

  // Figures-audit #6: the Axis dialog's extras (minor/inward ticks, divide-by,
  // tick font, Ln) -- null, and nothing changed, when no axis has one. y2
  // inherits yFmt exactly as its tick formatter above does. The per-axis
  // lists follow `axes` (`look`, above: Y3+ append theirs).
  // The module loads on demand (axisExtrasHook.ts): absent = none drawn yet.
  const extrasPlugin = axisExtrasApplier()?.(axes, look[0] as AxisFormat[], look[1] as AxisScale[], axisColor, { turned, scales, payload, typed: look[2] as boolean[], steps: look[3] as (number | null | undefined)[], scan: !xAscending, y2Own: !!y2Fmt || !hasY2, hidden: args.hidden, extent: args.yBreakExtent, breakMarks: args.yBreakMarks, errorBars: args.errorBars, errorSpans: args.errorSpans, cutParts: args.yBreakParts, styles: args.seriesStyles, box });
  if (extrasPlugin) plugins.push(extrasPlugin);
  fitSlots?.(); // after the extras: a grown (offset) Y2 still takes one slot
  const oriented = orientAxes(scales, axes, args.seriesStyles, args.exchangeXY); // horizontal bars: uplotOrient
  richLabels()?.planAxisTitles(oriented.axes, width, height, [sty.x?.size, sty.y?.size, sty.y2?.size].map((v) => v != null), args.titleRooms); // a title longer than its axis: wrapped, then smaller

  // The same colour read a live repaint uses (seriesColorsFor), so the two agree.
  const { series: seriesArr, bands } = buildSeriesDefs(payload, args, labels, xAscending, seriesColorsFor(args.bg));

  if (t && (tool === "pointer" || tool === "cursor")) plugins.push(t.hoverPlugin(tool, payload.yShift, payload)); // last: the hover tip / the snapped Data cursor guides
  padMarkerScales(oriented.scales, { x: !!xLim, y: !!yLim, y2: !!args.y2Lim }, seriesArr); // an autoscaled axis leaves room for the marker radius at each extreme (lib/bubblePad.ts)
  return {
    width,
    height,
    ...(args.title?.trim() ? { title: args.title.trim() } : {}),
    // Box-zoom in zoom/pointer (MAIN #18); region and select also track y
    // past a threshold (2-D box: MATLAB `onBGMouseUp` parity, GAP #96/#20;
    // select's box mask, gap audit 3 N2), neither rescales; pan/cursor disable drag; pointer hides the dashed crosshair.
    cursor: {
      drag:
        tool === "region" || tool === "select" ? { x: true, y: true, setScale: false, uni: 1 }
        : { x: tool === "zoom" || tool === "pointer", y: tool === "zoom" || tool === "pointer", uni: 1 },
      ...(tool === "pointer" ? { x: false, y: false } : {}),
    },
    // Region/select rubber-band -> matching caller (posToVal maps px->data;
    // caller orders/clamps); width<=0 (click) ignored. region's drag-end pick
    // (incl. the y0/y1 threshold + read-back scale, and hiding the just-
    // painted sliver box) is extracted to `regionSelectPick` — see its doc.
    hooks: {
      setCursor: [regionLiveBoxHook(tool)],
      ...(args.plotFrame ? { ready: [frameReadyHook(args.plotFrame)] } : {}),
      draw: [drawAutoFactors, noteNumberBoxes, (u: uPlot) => richLabels()?.drawExtraTitleLines(u)], // the lines of a wrapped axis title beyond the first; // UX audit 8 #8: the auto ×10ⁿ at the axis end
      setSelect: [
        (u: uPlot): void => {
          if (selectSpan(u)[1] <= 0) return;
          if (tool === "select") return void (args.onRangeSelect && selectBoxPick(u, payload, hasY2, args.onRangeSelect));
          if (tool !== "region" || !onRegionSelect) return;
          regionSelectPick(u, payload, hasY2, onRegionSelect);
        },
      ],
    },
    plugins: orientPlugins(plugins.map(compactPluginHooks), args.seriesStyles, args.exchangeXY),
    legend: { show: false },
    // Setting `scales.x.time` engages uPlot's CALENDAR-aware tick placement,
    // which snaps splits to day/month/year boundaries through `tzDate`. Left
    // unset, uPlot defaults to `ts => new Date(ts * 1e3)` and reads it with
    // LOCAL accessors — so ticks landed on local midnight while the labels
    // above render `timeZone: "UTC"` (and the Inspector literally promises
    // "(UTC)"). Placement and label must agree, or the same saved spec puts
    // its date ticks in different places in different timezones. Shifting by
    // the instant's own offset makes the local accessors read UTC fields —
    // exact (it follows DST per timestamp) and far cheaper than uPlot.tzDate,
    // which builds an Intl formatter per call.
    ...(Object.values(scales).some((sc) => sc.time) ? { tzDate: utcTzDate } : {}),
    ...oriented,
    padding: [autoFactorTopPad(null, factorAxes), hasY2 || args.yAxes?.length || (turned && oriented.axes.some((a) => (a.side as number) === 1)) ? null : xLabelRightPad(tickPx), null, null],
    series: seriesArr,
    ...(bands.length > 0 ? { bands } : {}),
  };
}
