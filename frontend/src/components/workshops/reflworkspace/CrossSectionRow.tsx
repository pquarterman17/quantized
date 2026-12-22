// Reflectometry workspace: one cross section of a data set: its switch, its mark, its spin, and its own Q range. Off means it
// is not fitted and not drawn, and nothing of it is lost.

import BufferedNumberField from "../../primitives/BufferedNumberField";
import { crossLook, spinName } from "../../../lib/reflDataSets";
import type { Spin } from "../reflectivity/reflFitData";
import type { WsData } from "./reflWsTypes";
import { Switch } from "../../primitives/Switch";
import { chipColour } from "./reflWsPlots";

export const SPIN_OPTIONS: { value: Spin; label: string }[] = [
  { value: "none", label: "no spin" },
  { value: "+", label: "++" },
  { value: "-", label: "−−" },
  { value: "+-", label: "+−" },
  { value: "-+", label: "−+" },
];

/** "++", "−−", "+−", "−+" (a real minus sign), or "" for an unpolarised curve. */
export const spinText = (s: Spin): string => spinName(s === "none" ? null : s).replace(/-/g, "−");

export default function CrossSectionRow({
  row,
  name,
  colour,
  window,
  onOff,
  onWindow,
  onSpin,
}: {
  row: WsData;
  /** "R1 ++": the data set and the cross section, for the accessible names. */
  name: string;
  colour: number;
  /** The window the data settings give when this cross section has none of its own: the field's placeholder. */
  window: { qMin: number | null; qMax: number | null };
  onOff: (off: boolean) => void;
  onWindow: (w: { qMin?: number | null; qMax?: number | null }) => void;
  onSpin: (s: Spin) => void;
}) {
  const spin = row.channel.spin;
  const look = crossLook(spin === "none" ? null : spin);
  const on = !row.off;
  return (
    <div className={`qzk-wsd-cs${on ? "" : " qzk-wsd-off"}`} data-testid="ws-cross-section" data-on={on}>
      <Switch checked={on} onChange={(v) => onOff(!v)} aria-label={`${name} on`} />
      <span className="qzk-wsd-mark" aria-hidden style={{ color: chipColour(colour) }} title={look.glyph}>
        {look.glyph}
      </span>
      <select
        className="qz-select qzk-wsd-spinpick"
        aria-label={`${name} cross section`}
        title="Which cross section this curve is"
        value={spin}
        onChange={(e) => onSpin(e.target.value as Spin)}
      >
        {SPIN_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <span className="qzk-wsd-q">
        <span className="qzk-wsd-dim">Q</span>
        <BufferedNumberField aria-label={`${name} Q min`} value={row.channel.qMin ?? undefined} placeholder={window.qMin == null ? "start" : String(window.qMin)} width={64} onValue={(v) => onWindow({ qMin: v ?? null })} />
        <span className="qzk-wsd-dim">to</span>
        <BufferedNumberField aria-label={`${name} Q max`} value={row.channel.qMax ?? undefined} placeholder={window.qMax == null ? "end" : String(window.qMax)} width={64} onValue={(v) => onWindow({ qMax: v ?? null })} />
      </span>
    </div>
  );
}
