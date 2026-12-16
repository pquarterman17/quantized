// The Box and Whiskers tabs of the box-look popup (plan item 53, S5, S15, S17, S18): style, fill, border, median line; whisker colour,
// width, dash and cap length. Every field is optional: empty / "auto" keeps what the box was drawn with.

import type { ReactNode } from "react";

import { BOX_DEFAULTS, BOX_STYLES, type BoxLook, type BoxStyle } from "../../../lib/boxLook";
import type { SeriesStyle } from "../../../lib/seriesStyleTypes";
import SeriesDashControl from "../../Inspector/SeriesDashControl";
import { Select } from "../../primitives";
import { Num, rowStyle, Well } from "./StatBoxFields";

export interface TabProps {
  look: BoxLook;
  set: (patch: Partial<BoxLook>) => void;
  /** The colour the box is drawn in when the look sets none (a hex). */
  base: string;
}

const STYLE_NAMES: Record<BoxStyle, string> = { box: "Box", ibeam: "I-shaped", diamond: "Diamond", notched: "Notched", none: "No box (whisker bar)", dots: "Dots only" };
const label = { margin: 0, minWidth: 92 } as const;

export function BoxTab({ look, set, base }: TabProps): ReactNode {
  const D = BOX_DEFAULTS;
  const none = look.style === "ibeam" || look.style === "none" || look.style === "dots" ? "This style has no rectangle: there is nothing to fill." : null;
  return (
    <div style={{ marginTop: 8 }}>
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={label}>Style</span>
        <Select aria-label="Box style" options={BOX_STYLES.map((s) => ({ value: s, label: STYLE_NAMES[s] }))} value={look.style ?? "box"} onChange={(e) => set({ style: e.target.value === "box" ? undefined : (e.target.value as BoxStyle) })} />
        {look.style === "notched" && <span className="qzk-ds-meta">The notch is the median ± 1.57 IQR / √n; where it passes the box it folds over, as in matplotlib.</span>}
      </div>
      <div style={rowStyle} title={none ?? undefined}>
        <span className="qzk-field-lbl" style={label}>Fill</span>
        <Well label="Fill colour" value={look.fillColor} fallback={base} onChange={(c) => set({ fillColor: c })} />
        <span className="qzk-ds-meta">opacity</span>
        <Num label="Fill opacity" value={look.fillAlpha} lo={0} hi={100} scale={100} unit="%" placeholder={String(D.fillAlpha * 100)} off={!!none} onSet={(v) => set({ fillAlpha: v })} />
      </div>
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={label}>Border</span>
        <Well label="Border colour" value={look.edgeColor} fallback={base} onChange={(c) => set({ edgeColor: c })} />
        <span className="qzk-ds-meta">width</span>
        <Num label="Border width" value={look.edgeWidth} lo={0.1} hi={10} unit="pt" presets="line" placeholder={String(D.edgeWidth)} onSet={(v) => set({ edgeWidth: v })} />
      </div>
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={label}>Median line</span>
        <Well label="Median colour" value={look.medianColor} fallback={base} onChange={(c) => set({ medianColor: c })} />
        <span className="qzk-ds-meta">width</span>
        <Num label="Median width" value={look.medianWidth} lo={0.1} hi={10} unit="pt" presets="line" placeholder={String(D.medianWidth)} onSet={(v) => set({ medianWidth: v })} />
      </div>
    </div>
  );
}

export function WhiskersTab({ look, set, base }: TabProps): ReactNode {
  const D = BOX_DEFAULTS;
  const line = { line: look.whiskerLine, dash: look.whiskerDash } as SeriesStyle;
  return (
    <div style={{ marginTop: 8 }}>
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={label}>Whisker</span>
        <Well label="Whisker colour" value={look.whiskerColor} fallback={base} onChange={(c) => set({ whiskerColor: c })} />
        <span className="qzk-ds-meta">width</span>
        <Num label="Whisker width" value={look.whiskerWidth} lo={0.1} hi={10} unit="pt" presets="line" placeholder={String(D.whiskerWidth)} onSet={(v) => set({ whiskerWidth: v })} />
      </div>
      <SeriesDashControl
        channel={0} style={line} drawnLine={look.whiskerLine ?? "solid"}
        setSeriesStyle={(_c, patch) => set({
          whiskerLine: patch.line === undefined || patch.line === "solid" ? undefined : (patch.line as BoxLook["whiskerLine"]),
          whiskerDash: patch.line === "custom" && Array.isArray(patch.dash) ? patch.dash : undefined,
        })}
      />
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={label}>Cap length</span>
        <Num label="Cap length" value={look.capLength} lo={0} hi={100} unit="%" placeholder={String(D.capLength)} title="Cap length in percent of the box width; 0 draws no caps" onSet={(v) => set({ capLength: v })} />
        <span className="qzk-ds-meta">of the box width</span>
        <span className="qzk-ds-meta">cap width</span>
        <Num label="Cap width" value={look.capWidth} lo={0.1} hi={10} unit="pt" presets="line" placeholder="whisker's" title="The caps' line width; empty follows the whisker width" onSet={(v) => set({ capWidth: v })} />
      </div>
    </div>
  );
}
