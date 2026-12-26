// The small fields of the box-look popup (plan item 53): a colour well that shows "automatic" when unset, a number box whose empty state is
// "unset", and the symbol shape list. Shared by the popup's tabs.

import type { ReactNode } from "react";

import type { SizePresetKind } from "../../../lib/sizePresets";
import { KIND_NAMES } from "../../../lib/symbolGeometry";
import { MARKER_SHAPES } from "../../../lib/markerShapes";
import { MARK_SHAPES } from "../../../lib/boxLook";
import type { MarkerKind } from "../../../lib/seriesStyleTypes";
import BufferedNumberField from "../../primitives/BufferedNumberField";
import IconSelect from "../../primitives/IconSelect";
import { symbolOptions } from "../../primitives/iconPictures";
import { Button } from "../../primitives/ButtonSelect";

export const rowStyle = { display: "flex", alignItems: "center", gap: 10, marginTop: 8, flexWrap: "wrap" } as const;
const HEX = /^#[0-9a-fA-F]{6}$/;

/** A colour: the picker shows the colour the part is drawn in while the value is unset; "automatic" clears it. */
export function Well({ label, value, fallback, onChange }: { label: string; value: string | undefined; fallback: string; onChange: (c: string | undefined) => void }): ReactNode {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
      <input
        type="color" aria-label={label} title={value ? label : `${label} (automatic: the box's colour)`} value={HEX.test(value ?? "") ? value : fallback}
        onChange={(e) => onChange(e.target.value)} style={{ width: 24, height: 22, padding: 0, border: "1px solid var(--border)" }}
      />
      {value ? <Button type="button" variant="ghost" size="sm" aria-label={`${label}: automatic`} onClick={() => onChange(undefined)}><span className="qzk-auto-chip">Auto</span></Button> : <span className="qzk-ds-meta">auto</span>}
    </span>
  );
}

/** A number: empty = unset (the default shows as the placeholder), out of range = ignored. `scale`: shown = stored x scale. */
export function Num({ label, value, lo, hi, unit, placeholder, scale = 1, off, title, presets, onSet }: {
  presets?: SizePresetKind; label: string; value: number | undefined; lo: number; hi: number; unit: string; placeholder: string; scale?: number; off?: boolean; title?: string; onSet: (v: number | undefined) => void;
}): ReactNode {
  return (
    <BufferedNumberField
      aria-label={label} title={title ?? `${label}, ${lo} to ${hi} ${unit}`} width={56} unit={unit} presets={presets} placeholder={placeholder} disabled={off}
      value={value === undefined ? undefined : Math.round(value * scale * 1000) / 1000} min={lo} max={hi}
      onValue={(v) => onSet(v === undefined ? undefined : v / scale)}
    />
  );
}

const SHAPE_OPTIONS = symbolOptions(MARK_SHAPES.map((value) => ({ value, label: MARKER_SHAPES.find((s) => s.value === value)?.label ?? KIND_NAMES[value as MarkerKind] ?? value })));

export function ShapeSelect({ label, value, fallback, onChange }: { label: string; value: string | undefined; fallback: string; onChange: (s: string) => void }): ReactNode {
  return <IconSelect aria-label={label} options={SHAPE_OPTIONS} value={value ?? fallback} onChange={onChange} />;
}
