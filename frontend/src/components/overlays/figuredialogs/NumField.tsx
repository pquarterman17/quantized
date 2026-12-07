// A typed number in a figure popup: a label, a narrow text field that shows its range beside it when the text is not a number
// in range, and `parse`, the one reading of it (blank = the default, null = not valid). Shared by the Pie and Polar popups.

import type { SizePresetKind } from "../../../lib/sizePresets";
import SizeCombo from "../../primitives/SizeCombo";

/** A typed number: `undefined` for blank (the default), `null` for text that is not a number in range. */
export function parse(text: string, lo: number, hi: number, int = false): number | undefined | null {
  if (text.trim() === "") return undefined;
  const n = Number(text);
  return Number.isFinite(n) && n >= lo && n <= hi && (!int || Number.isInteger(n)) ? n : null;
}
export const txt = (v: number | undefined): string => (v === undefined ? "" : String(v));

export function Num({ label, value, set, lo, hi, int, placeholder, unit, hint, presets }: {
  presets?: SizePresetKind; label: string; value: string; set: (v: string) => void; lo: number; hi: number; int?: boolean; placeholder: string; unit?: string;
  /** What the beside-the-field message says when the text is not valid (default: the range). */
  hint?: string;
}) {
  const bad = parse(value, lo, hi, int) === null;
  return (
    <label className="qzk-field-lbl" style={{ margin: 0, display: "flex", alignItems: "center", gap: 6 }}>
      <span style={{ minWidth: 150 }}>{label}</span>
      <SizeCombo presets={presets} label={label} onPick={set}>
        <input
          type="text"
          className="qz-input qz-num"
          style={{ width: 72, ...(bad ? { borderColor: "var(--danger, #c33)" } : {}) }}
          aria-label={label}
          aria-invalid={bad}
          placeholder={placeholder}
          value={value}
          onChange={(e) => set(e.target.value)}
        />
      </SizeCombo>
      {unit && <span className="qzk-ds-meta">{unit}</span>}
      {bad && <span className="qzk-ds-meta" style={{ color: "var(--danger, #c33)" }}>{hint ?? `${lo} to ${hi}${int ? ", whole" : ""}`}</span>}
    </label>
  );
}
