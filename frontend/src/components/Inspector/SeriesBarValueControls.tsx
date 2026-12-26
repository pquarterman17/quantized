// The value written on each bar of one curve (wave 52, Origin's data labels of a column): where (off, beyond the end, inside the end, in the
// centre, at the foot), its number format and decimals, size, colour, turned text, and for a 100 % stack the percent. Lives in the curve popup's
// "Fill and bars" tab. Off by default; where it cannot apply it is disabled WITH the reason. Rules: `lib/barValues.ts` (canvas) and
// `calc/figure_bar_values.py` (export): one placement rule, said in the note below.

import type { SeriesStyle } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { Checkbox } from "../primitives/Checkbox";
import { NumberField } from "../primitives/NumberField";
import { Select } from "../primitives";
import { Button } from "../primitives/ButtonSelect";

interface Props {
  channel: number;
  style: SeriesStyle;
  /** Every curve's (draft) style: whether the stack on this curve's axis is a share. */
  styles: Record<number, SeriesStyle>;
  /** A statistics bar chart: it writes the plotted value (a 100 % layout is plotted in percent already), so there is no percent switch. */
  statBar?: boolean;
  setSeriesStyle: (channel: number, patch: Partial<SeriesStyle>, coalesce?: string) => void;
}

const row = { display: "flex", alignItems: "center", gap: 10, marginTop: 8, flexWrap: "wrap" } as const;
const POSITIONS = [
  { value: "off", label: "Off" },
  { value: "outside", label: "Beyond the end" },
  { value: "inside", label: "Inside the end" },
  { value: "centre", label: "Centre" },
  { value: "foot", label: "At the foot" },
];
const FORMATS = [
  { value: "auto", label: "Automatic" },
  { value: "fixed", label: "Fixed decimals" },
  { value: "sci", label: "Scientific" },
];
const hexOf = (c: string | undefined): string => (c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : "#000000");

export default function SeriesBarValueControls({ channel, style, styles, statBar, setSeriesStyle }: Props) {
  const y2 = useApp((s) => s.y2Keys);
  const bars = !!style.bars;
  const on = bars && !!style.barValue;
  const set = (patch: Partial<SeriesStyle>, coalesce?: string) => setSeriesStyle(channel, patch, coalesce);
  const share = !!style.stack && Object.entries(styles).some(([ch, s]) => !!s?.stack && !!s.stackPercent && !!y2?.includes(Number(ch)) === !!y2?.includes(channel));
  const reason = bars ? null : "Turn on Bars above to write the value on each bar.";
  return (
    <div role="group" aria-label="Bar value options" style={{ marginTop: 10 }}>
      <div style={row} title={reason ?? undefined}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Value on the bar</span>
        <Select
          aria-label="Value on the bar" disabled={!bars} value={on ? style.barValue : "off"} options={POSITIONS}
          title="Write each bar's value: beyond its end, inside its end, in its centre or at its foot (off by default)"
          onChange={(e) => set(e.target.value === "off" ? { barValue: undefined } : { barValue: e.target.value as SeriesStyle["barValue"] })}
        />
      </div>
      {on && (
        <>
          <div style={row}>
            <Select
              aria-label="Value format" value={style.barValueFmt ?? "auto"} options={FORMATS}
              onChange={(e) => set({ barValueFmt: e.target.value === "auto" ? undefined : (e.target.value as SeriesStyle["barValueFmt"]) })}
            />
            <NumberField
              aria-label="Value decimals" title="Decimals (0 to 8; 2 when empty); automatic writes 6 significant figures" unit="dec" width={48}
              disabled={(style.barValueFmt ?? "auto") === "auto"} placeholder="2" value={style.barValueDigits != null ? String(style.barValueDigits) : ""}
              onChange={(v) => {
                const n = Number(v);
                if (v.trim() === "") set({ barValueDigits: undefined });
                else if (Number.isInteger(n) && n >= 0 && n <= 8) set({ barValueDigits: n });
              }}
            />
            <NumberField
              aria-label="Value size" presets="font" title="Text size, points (4 to 72; 9 when empty)" unit="pt" width={48} placeholder="9"
              value={style.barValueSize != null ? String(style.barValueSize) : ""}
              onChange={(v) => {
                const n = Number(v);
                if (v.trim() === "") set({ barValueSize: undefined });
                else if (Number.isFinite(n) && n >= 4 && n <= 72) set({ barValueSize: n });
              }}
            />
            <input
              type="color" aria-label="Value colour" title="Value colour (default: the text colour)" value={hexOf(style.barValueColor)}
              onChange={(e) => set({ barValueColor: e.target.value }, `bar-value-color:${channel}`)} style={{ width: 24, height: 22, padding: 0, border: "1px solid var(--border)" }}
            />
            {style.barValueColor && (
              <Button type="button" variant="ghost" size="sm" aria-label="Value colour: text colour" onClick={() => set({ barValueColor: undefined })}><span className="qzk-auto-chip">Auto</span></Button>
            )}
          </div>
          <div style={row}>
            <Checkbox checked={!!style.barValueTurn} title="Turn the text to run along a vertical bar" onChange={(c) => set({ barValueTurn: c ? true : undefined })}>
              Turned text
            </Checkbox>
            <Checkbox
              checked={share && style.barValueShare === "percent"} disabled={!share}
              title={share ? "Write the percent of the 100 % stack instead of the true value" : statBar ? "A statistics bar chart writes the plotted value; a 100 % layout is plotted in percent already." : "Only a 100 % stack has a percent: turn on Stack to 100 % above."}
              onChange={(c) => set({ barValueShare: c ? "percent" : undefined })}
            >
              Percent
            </Checkbox>
          </div>
          <div className="qzk-ds-meta" style={{ marginTop: 6 }}>
            {statBar
              ? "A stacked bar shows its own value. Beyond the end starts over the error bar and the n caption; a label too big for the inside moves beyond the end; with no room there it is left out."
              : "A stacked bar shows its own value (the total is \"Stack total\" in the Marks tab); a floating bar shows its length. A label too big for the inside moves beyond the end; with no room there it is left out."}
          </div>
        </>
      )}
    </div>
  );
}
