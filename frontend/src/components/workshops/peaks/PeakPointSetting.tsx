// Peaks ▸ "Peaks point": which way the peaks point. Automatic (default) searches a transmittance column's
// absorption bands as dips and everything else as peaks; Up and Down override it. Kept above the peak list,
// outside Advanced, because a user with dips has to find it. A change applies at once (it re-runs the find),
// and the line below names what the last search used and why.

import { Select } from "../../primitives";
import { directionNote, type DirectionChoice, type PeakPoint } from "../../../lib/peakDirection";

const OPTIONS = [
  { value: "auto", label: "Automatic" },
  { value: "up", label: "Up (peaks)" },
  { value: "down", label: "Down (dips)" },
];

interface Props {
  point: PeakPoint;
  onPoint: (p: PeakPoint) => void;
  /** What the last search used, for the dataset it ran on. */
  used: DirectionChoice | null;
  disabled?: boolean;
}

export default function PeakPointSetting({ point, onPoint, used, disabled }: Props) {
  const note = directionNote(used);
  return (
    <div style={{ marginBottom: 6 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}
        title="Automatic searches the bands of a transmittance spectrum as dips and everything else as peaks.">
        <span style={{ fontSize: "var(--font-size-sm)", color: "var(--text-faint)" }}>Peaks point</span>
        <Select aria-label="Peaks point" options={OPTIONS} value={point} disabled={disabled}
          onChange={(e) => onPoint(e.target.value as PeakPoint)} />
      </div>
      {note && <div className="qzk-ds-meta" role="status" style={{ color: "var(--text-faint)", marginTop: 2 }}>{note}</div>}
    </div>
  );
}
