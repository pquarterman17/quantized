// The number box of an axis popup row: a plain text box, or (with `presets`) a type-or-pick size box. Shared by the Scale,
// Labels and Line & ticks tabs so the three read one list for one kind of quantity.

import type { SizePresetKind } from "../../../lib/sizePresets";
import SizeCombo from "../../primitives/SizeCombo";

export default function AxisTextInput({ label, value, placeholder, disabled, title, presets, onText }: {
  label: string;
  value: string;
  placeholder?: string;
  disabled?: boolean;
  title?: string;
  presets?: SizePresetKind;
  onText: (text: string) => void;
}) {
  return (
    <SizeCombo presets={presets} onPick={onText} label={label}>
      <input className="qz-input qz-num" aria-label={label} value={value} placeholder={placeholder} disabled={disabled} title={title} onChange={(e) => onText(e.target.value)} />
    </SizeCombo>
  );
}
