// The legend row's inline rename field (double-click a row's text). Lazy: `PlotLegend` loads it on the first rename, so the legend itself
// pays nothing for it at first paint. The swatch stays where it was (`sample`); Enter commits, Escape and a blur follow the legend's own rules.
import type { ReactNode } from "react";

export default function LegendRowEditor({ sample, label, value, onChange, onCommit, onCancel }: {
  sample: ReactNode;
  /** The row's own text: the field's name and its placeholder. */
  label: string;
  value: string;
  onChange: (v: string) => void;
  onCommit: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="it">
      {sample}
      <input
        className="qz-input"
        autoFocus
        style={{ width: 90, height: 18, padding: "0 4px" }}
        aria-label={`Legend label for ${label}`}
        value={value}
        placeholder={label}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onCommit}
        onKeyDown={(e) => {
          if (e.key === "Enter") onCommit();
          if (e.key === "Escape") onCancel();
        }}
      />
    </div>
  );
}
