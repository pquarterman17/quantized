// The curve mini-bar's controls. Each writes what the Format panel and the
// right-click menu write (lib/curveMode.ts), as one undo step.

import type { ReactNode, RefObject } from "react";
import type uPlot from "uplot";

import { curveModeOf, curveModePatch, widthPatch, type CurveMode } from "../../../lib/curveMode";
import { PALETTE } from "../../../lib/plotMenu";
import { onLoadFailure, runLazy } from "../../../lib/runLazy";
import { openFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import { Button } from "../../primitives/ButtonSelect";
import IconSelect, { type IconOption } from "../../primitives/IconSelect";
import { NumberField } from "../../primitives/NumberField";
import { SegmentedControl } from "../../primitives/SegmentedControl";

const swatch = (css: string): ReactNode => <span className="qzk-swatch-pic" style={{ background: css }} />;
const cssOf = (color: string) => (color.startsWith("--") ? `var(${color})` : color);
const COLOURS: IconOption[] = PALETTE.map((c) => ({ value: c.value, label: c.title, icon: swatch(cssOf(c.value)) }));

const picture = (line: boolean, dots: boolean) => (
  <svg width="22" height="12" viewBox="0 0 22 12" aria-hidden="true">
    {line && <path d="M2 9L11 3L20 7" fill="none" stroke="currentColor" strokeWidth="1.5" />}
    {dots && [[2, 9], [11, 3], [20, 7]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2" fill="currentColor" />)}
  </svg>
);
const MODES: { value: CurveMode; label: ReactNode; ariaLabel: string }[] = [
  { value: "line", label: picture(true, false), ariaLabel: "Line" },
  { value: "scatter", label: picture(false, true), ariaLabel: "Scatter" },
  { value: "both", label: picture(true, true), ariaLabel: "Line + symbol" },
];

/** The colour the canvas draws curve `i` in, while its style names none. */
function drawnColour(u: uPlot | null, i: number): string {
  const stroke = u?.series[i + 1]?.stroke as unknown;
  const css = typeof stroke === "function" ? (stroke as (u: uPlot, i: number) => unknown)(u!, i + 1) : stroke;
  return typeof css === "string" ? css : "transparent";
}

export default function CurveMiniBar({ channel, plotted, plotRef }: { channel: number; plotted: readonly number[]; plotRef: RefObject<uPlot | null> }) {
  const style = useApp((s) => s.seriesStyles[channel]) ?? {};
  const trace = useApp((s) => s.defaultTrace);
  const hiddenChannels = useApp((s) => s.hiddenChannels);
  const setSeriesStyle = useApp((s) => s.setSeriesStyle);
  const toggleHidden = useApp((s) => s.toggleHidden);
  const activeId = useApp((s) => s.activeId);
  const hidden = hiddenChannels.includes(channel);
  const only = !hidden && !plotted.some((c) => c !== channel && !hiddenChannels.includes(c));
  const mode = curveModeOf(style, trace);
  const colour = style.color ?? "";
  const colours: IconOption[] = [
    { value: "", label: "Automatic", icon: swatch(style.color ? "transparent" : drawnColour(plotRef.current, plotted.indexOf(channel))) },
    ...COLOURS,
    ...(colour && !COLOURS.some((c) => c.value === colour) ? [{ value: colour, label: `Custom (${colour})`, icon: swatch(cssOf(colour)) }] : []),
  ];
  const fit = () =>
    void runLazy("Opening the curve fit…", () => import("../plotMenuRun")).then((m) => m.fitCurve(useApp.getState, activeId ?? undefined, channel), onLoadFailure);

  return (
    <>
      <IconSelect aria-label="Curve color" title="Curve color" options={colours} value={colour} onChange={(v) => setSeriesStyle(channel, { color: v || undefined })} />
      <SegmentedControl<CurveMode> aria-label="Draw as" options={MODES} value={mode} onChange={(m) => setSeriesStyle(channel, curveModePatch(style, m))} />
      <NumberField
        aria-label="Curve line width" presets="line" unit="pt" width={44} placeholder="1.5"
        value={style.width != null && mode !== "scatter" ? String(style.width) : ""}
        disabled={mode === "scatter"} title={mode === "scatter" ? "This curve draws no line." : "Line width"}
        onChange={(v) => {
          const patch = widthPatch(v);
          if (patch) setSeriesStyle(channel, patch);
        }}
      />
      <Button size="sm" disabledReason={only && "It is the only visible curve."} onClick={() => toggleHidden(channel)}>{hidden ? "Show" : "Hide"}</Button>
      <Button size="sm" onClick={fit}>Fit this curve…</Button>
      <Button size="sm" onClick={() => openFigureDialog({ kind: "plotDetails", channel })}>Format curve…</Button>
    </>
  );
}
