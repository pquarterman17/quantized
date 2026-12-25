// A colour field for the plot-object popups (plan item 56): the palette's series colours in front, a free colour after
// them (the browser's colour picker), and "Auto" for the colour the plot chooses. The value is a "#rrggbb" string, or
// undefined for Auto. Controlled, so a popup holds it in its draft until Apply.
import { SERIES_VARS, cssVar } from "../../../lib/uplotOpts";
import { Button } from "../../primitives/ButtonSelect";

/** "#rrggbb" for a CSS colour a swatch resolves to (an `rgb()` form is converted; anything else is not a free-colour value). */
export function hexOf(css: string): string | undefined {
  const t = css.trim();
  if (/^#[0-9a-f]{6}$/i.test(t)) return t.toLowerCase();
  const m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(t);
  return m ? `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("")}` : undefined;
}

export default function ColorField({ label, value, onChange, autoLabel = "Auto" }: {
  label: string;
  value: string | undefined;
  onChange: (hex: string | undefined) => void;
  autoLabel?: string;
}) {
  const swatches = SERIES_VARS.map((tok, i) => ({ tok, i, hex: hexOf(cssVar(tok)) })).filter((s) => s.hex);
  return (
    <div role="group" aria-label={label} style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
      <span className="qzk-field-lbl" style={{ margin: 0, minWidth: 96 }}>{label}</span>
      {swatches.map((s) => (
        <button
          key={s.tok}
          type="button"
          title={`Series ${s.i + 1}`}
          aria-label={`${label}: series ${s.i + 1}`}
          aria-pressed={value === s.hex}
          onClick={() => onChange(s.hex)}
          style={{ width: 16, height: 16, padding: 0, background: s.hex, border: value === s.hex ? "2px solid var(--text)" : "1px solid var(--border)", borderRadius: 3 }}
        />
      ))}
      <input
        type="color"
        aria-label={`${label}, any colour`}
        value={value ?? "#000000"}
        onChange={(e) => onChange(e.target.value)}
        style={{ width: 26, height: 22, padding: 0 }}
      />
      <Button type="button" variant="ghost" size="sm" aria-pressed={value === undefined} onClick={() => onChange(undefined)}>{autoLabel}</Button>
    </div>
  );
}
