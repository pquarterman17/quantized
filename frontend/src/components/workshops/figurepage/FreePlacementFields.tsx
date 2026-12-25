// The free-placement controls of the Figure Page window: the Placement choice, and the Left / Top / Width / Height of the
// selected panel, typed in percent of the page. A typed value folds into one undo step per field; the frame is the panel's plot
// area (the export's `page_rect`), tick numbers and axis titles sit outside it.

import { useState } from "react";

import type { PageRect, PagePlacement } from "../../../lib/pageDocument";
import { NumberField } from "../../primitives/NumberField";
import { Button, Select } from "../../primitives";

const NAMES = ["Left", "Top", "Width", "Height"] as const;
const pct = (v: number): string => String(Math.round(v * 1e6) / 1e4);

export function PlacementSelect({ id, value, onChange }: { id: string; value: PagePlacement; onChange: (v: PagePlacement) => void }) {
  return (
    <Select
      id={id}
      aria-label="Placement"
      options={[{ value: "grid", label: "grid" }, { value: "free", label: "free (each panel at its own place)" }]}
      value={value}
      onChange={(e) => onChange(e.target.value as PagePlacement)}
    />
  );
}

export function RectFields({ index, rect, own, onRect }: {
  index: number;
  rect: PageRect;
  /** The panel has a rect of its own (else it stands at its grid cell's place). */
  own: boolean;
  onRect: (rect: PageRect | null, key: string) => string | null;
}) {
  const [issue, setIssue] = useState("");
  const apply = (field: number, text: string) => {
    const n = Number(text);
    if (text.trim() === "" || !Number.isFinite(n)) return setIssue(`${NAMES[field].toLowerCase()} must be a number`);
    const next = rect.map((v, k) => (k === field ? n / 100 : v)) as PageRect;
    const why = onRect(next, `rect-${index}-${field}`);
    setIssue(why ? `Not applied: ${why}.` : "");
  };
  return (
    <>
      <label className="qzk-field-lbl">Place on the page (% of its width, height)</label>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
        {NAMES.map((n, k) => (
          <NumberField key={n} aria-label={n} unit={n[0]} value={pct(rect[k])} onChange={(t) => apply(k, t)} width={52} />
        ))}
      </div>
      {issue && <div role="alert" className="qzk-helptext" style={{ color: "var(--danger)" }}>{issue}</div>}
      {own && <Button onClick={() => { onRect(null, `rect-${index}-reset`); setIssue(""); }} title="Put this panel back where its grid cell puts it">Reset place</Button>}
    </>
  );
}
