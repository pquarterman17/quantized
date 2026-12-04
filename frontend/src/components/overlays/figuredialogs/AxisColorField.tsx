// A colour field of the figure popups: the swatch the other popups use (a native colour input) beside a text field
// that takes "#rrggbb", with "theme" -- no colour of its own -- as the empty choice and a button to get back to it.
// One component for every `#rrggbb` field of the axis popup (axis line, grid, minor grid, tick labels, special ticks).
// The popups of notes and shapes have rows with the series colours in front: `ColorField.tsx`.

import { useId } from "react";

interface Props {
  /** `#rrggbb`, or "" for the theme's colour. */
  value: string;
  onChange: (v: string) => void;
  /** The text field's accessible name (the swatch is "<label> swatch"). */
  label: string;
  /** What the swatch shows while the value is empty. */
  fallback?: string;
  disabled?: boolean;
}

export default function AxisColorField({ value, onChange, label, fallback = "#808080", disabled }: Props) {
  const tip = useId();
  const hex = /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toLowerCase() : null;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
      <input
        type="color"
        aria-label={`${label} swatch`}
        title={hex ? `${hex}: pick another` : "Theme color: pick one"}
        disabled={disabled}
        value={hex ?? fallback}
        style={{ width: 26, height: 22, padding: 0, opacity: hex ? 1 : 0.45 }}
        onChange={(e) => onChange(e.target.value)}
      />
      <input
        className="qz-input qz-num"
        style={{ minWidth: 0, flex: 1 }}
        aria-label={label}
        disabled={disabled}
        value={value}
        placeholder="theme"
        onChange={(e) => onChange(e.target.value)}
      />
      <button type="button" className="qz-btn" aria-label={`${label}: theme`} title="Use the theme's color" aria-describedby={value === "" ? tip : undefined} disabled={disabled || value === ""} onClick={() => onChange("")}>
        Theme
      </button>
      <span id={tip} hidden>The color is already the theme's.</span>
    </span>
  );
}
