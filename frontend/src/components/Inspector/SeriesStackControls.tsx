// Stacks and side-by-side bars of one curve (wave 52, Origin's stacked and grouped columns): stack on the curves before it, stack the whole
// stack to 100 %, and stand beside the other bar curves with a gap. Lives in the curve popup's "Fill and bars" tab. Where an option cannot
// apply it is disabled WITH the reason. Rules: `lib/barKinds.ts` (canvas) and `calc/figure_bar_kinds.py` (export).

import type { SeriesStyle } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { Checkbox } from "../primitives/Checkbox";
import { NumberField } from "../primitives/NumberField";

interface Props {
  channel: number;
  style: SeriesStyle;
  /** Every curve's (draft) style, to keep a stack's or a group's curves in step. */
  styles: Record<number, SeriesStyle>;
  setSeriesStyle: (channel: number, patch: Partial<SeriesStyle>, coalesce?: string) => void;
}

const row = { display: "flex", alignItems: "center", gap: 10, marginTop: 8, flexWrap: "wrap" } as const;

export default function SeriesStackControls({ channel, style, styles, setSeriesStyle }: Props) {
  const y2 = useApp((s) => s.y2Keys);
  const log = useApp((s) => (y2?.includes(channel) ? (s.y2Scale ?? s.yScale) : s.yScale) === "log");
  // The curves on this curve's Y axis: a stack and a group are per axis.
  const sameAxis = (ch: number): boolean => !!y2?.includes(ch) === !!y2?.includes(channel);
  const peers = (pick: (s: SeriesStyle) => boolean): number[] =>
    Object.keys(styles).map(Number).filter((ch) => ch !== channel && sameAxis(ch) && pick(styles[ch] ?? {}));
  const drawn = !!style.bars || style.fill === "under";
  const stacked = !!style.stack;
  const percent = !!style.stackPercent || (stacked && peers((s) => !!s.stack && !!s.stackPercent).length > 0);
  const side = !!style.barSide;
  const canSide = !!style.bars && !stacked && !style.float && !style.hist;
  // A NEW stack keeps its negatives apart from its positives (the diverging stack of Origin, Excel and matplotlib); it joins the stack it lands on.
  const stackPeers = peers((s) => !!s.stack);
  const setStack = (on: boolean) =>
    setSeriesStyle(channel, on ? { stack: true, stackSigned: stackPeers.length ? styles[stackPeers[0]]?.stackSigned : true } : { stack: undefined, stackTotal: undefined, stackPercent: undefined, stackSigned: undefined });
  const signed = !!style.stackSigned && !percent;
  const setSigned = (on: boolean) => {
    for (const ch of [channel, ...peers((s) => !!s.stack)]) setSeriesStyle(ch, { stackSigned: on ? true : undefined });
  };
  const setPercent = (on: boolean) => {
    for (const ch of [channel, ...peers((s) => !!s.stack)]) setSeriesStyle(ch, { stackPercent: on ? true : undefined });
  };
  const setGap = (v: number | undefined) => {
    for (const ch of [channel, ...peers((s) => !!s.barSide)]) setSeriesStyle(ch, { barGap: v });
  };
  return (
    <div role="group" aria-label="Stack and group" style={{ marginTop: 10 }}>
      <div style={row}>
        <Checkbox
          checked={stacked} disabled={!drawn && !stacked}
          title={drawn ? "Sit on the running total of the stacked curves before this one, on the same Y axis" : "Turn on Bars or an Under fill above to stack this curve."}
          onChange={setStack}
        >
          Stack on the curves above
        </Checkbox>
      </div>
      {stacked && (
        <div style={row}>
          <Checkbox
            checked={percent && !log} disabled={log}
            title={log ? "A 100 % stack needs a linear axis: this one is drawn as a plain stack." : "Draw the stack on this Y axis as shares of its sum, 0 to 100 %. The cursor still reads the true values; a row with a negative value or a sum of zero is left out."}
            onChange={setPercent}
          >
            Stack to 100 %
          </Checkbox>
          {log && <span className="qzk-ds-meta">needs a linear axis</span>}
        </div>
      )}
      {stacked && !!style.bars && (
        <div style={row}>
          <Checkbox
            checked={signed} disabled={percent}
            title={percent ? "A 100 % stack is shares of one sum: it has no negative side." : "Stack the negative values downward (leftward on sideways bars) from zero on their own running total, apart from the positives, so a stack of mixed signs never overlaps. Off: one running total, as in older files."}
            onChange={setSigned}
          >
            Stack negatives separately
          </Checkbox>
        </div>
      )}
      <div style={row}>
        <Checkbox
          checked={side} disabled={!canSide}
          title={canSide ? "Stand beside the other side-by-side bar curves at each X, inside one slot" : stacked ? "A stacked bar sits on its stack: it cannot stand beside others." : "Turn on Bars above to put this curve beside the others."}
          onChange={(c) => setSeriesStyle(channel, { barSide: c ? true : undefined, barGap: c ? style.barGap : undefined })}
        >
          Side by side with the other bars
        </Checkbox>
        {side && (
          <>
            <span className="qzk-ds-meta">gap between bars</span>
            <NumberField
              aria-label="Gap between bars" title="Gap between the bars of a group, % of a bar's width (0 to 100); the group's width is the first side-by-side curve's Bar width"
              unit="%" width={52} placeholder="0" value={style.barGap != null ? String(Math.round(style.barGap * 100)) : ""}
              onChange={(v) => {
                const n = Number(v);
                if (v.trim() === "") setGap(undefined);
                else if (Number.isFinite(n) && n >= 0 && n <= 100) setGap(n / 100);
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}
