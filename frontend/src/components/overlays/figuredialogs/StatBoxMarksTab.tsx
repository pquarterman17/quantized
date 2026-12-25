// The Marks tab of the box-look popup (plan item 53, S10, S14-S16): the symbols for the outliers, the mean, the median and up to four
// percentiles (1, 99, min, max or a typed one). Each has on / off, shape (the app's list), size in points, fill and edge colour.

import { useState, type ReactNode } from "react";

import { MAX_PERCENTILES, OPEN_MARK_SHAPES, type BoxLook, type MarkLook, type PercentileKey, type PercentileLook } from "../../../lib/boxLook";
import { Checkbox } from "../../primitives/Checkbox";
import { Num, rowStyle, ShapeSelect, Well } from "./StatBoxFields";
import type { TabProps } from "./StatBoxTabs";

interface Def {
  shape: string;
  size: number;
}

export function MarkRow({ name, mark, def, on, base, onChange, head }: { name: string; mark: MarkLook | undefined; def: Def; on: boolean; base: string; onChange: (m: MarkLook) => void; head?: ReactNode }): ReactNode {
  const shape = mark?.shape ?? def.shape;
  const open = OPEN_MARK_SHAPES.has(shape);
  const patch = (p: Partial<MarkLook>): void => {
    const next: Record<string, unknown> = { ...mark, ...p };
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    onChange(next as MarkLook);
  };
  return (
    <div style={rowStyle} role="group" aria-label={name}>
      <Checkbox checked={on} ariaLabel={`${name} on`} onChange={(c) => patch({ on: c })}>{name}</Checkbox>
      {head}
      <ShapeSelect label={`${name} shape`} value={mark?.shape} fallback={def.shape} onChange={(s) => patch({ shape: s })} />
      <Num label={`${name} size`} value={mark?.size} lo={1} hi={30} unit="pt" presets="symbol" placeholder={String(def.size)} onSet={(v) => patch({ size: v })} />
      <span title={open ? "This shape has no inside" : undefined} style={open ? { opacity: 0.4 } : undefined}>
        <Well label={`${name} fill`} value={mark?.fill} fallback={base} onChange={(c) => patch({ fill: c })} />
      </span>
      <Well label={`${name} edge`} value={mark?.edge} fallback={base} onChange={(c) => patch({ edge: c })} />
    </div>
  );
}

const SLOT_DEFAULT: PercentileKey[] = [1, 99, "min", "max"];

/** `text` as a percentile key: a number from 0 to 100, "min" or "max"; null when it is none of them. */
export function parsePercentile(text: string): PercentileKey | null {
  const t = text.trim().toLowerCase();
  if (t === "min" || t === "max") return t;
  const n = Number(t);
  return t !== "" && Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
}

function PercentileRow({ slot, item, base, onChange }: { slot: number; item: PercentileLook | undefined; base: string; onChange: (p: PercentileLook) => void }): ReactNode {
  const [text, setText] = useState(String(item?.p ?? SLOT_DEFAULT[slot]));
  const p = parsePercentile(text);
  const key = p ?? item?.p ?? SLOT_DEFAULT[slot];
  const def = typeof key === "number" ? { shape: "cross", size: 6 } : { shape: "hbar", size: 8 };
  const field = (
    <input
      className="qz-input qz-num" style={{ width: 52 }} aria-label={`Percentile ${slot + 1}`} aria-invalid={p === null} value={text}
      title="1, 99, min, max or a percentile from 0 to 100" onChange={(e) => {
        setText(e.target.value);
        const next = parsePercentile(e.target.value);
        if (next !== null && item) onChange({ ...item, p: next });
      }}
    />
  );
  return (
    <MarkRow
      name={`Percentile ${slot + 1}`} mark={item} def={def} on={!!item?.on} base={base} head={field}
      onChange={(m) => onChange({ ...m, p: key })}
    />
  );
}

/** `meanDefault`: the "all groups" look draws a mean this group's own look does not restate (it inherits it). */
export function MarksTab({ look, set, base, outliersDefault, meanDefault = false }: TabProps & { outliersDefault: boolean; meanDefault?: boolean }): ReactNode {
  const pct = look.percentiles ?? [];
  const setPct = (slot: number, v: PercentileLook): void => {
    // the slot of a percentile is its place in the list: a slot further down pads the ones above it with off entries
    const next: PercentileLook[] = Array.from({ length: Math.max(pct.length, slot + 1) }, (_, k) => pct[k] ?? { p: SLOT_DEFAULT[k] ?? 1 });
    next[slot] = v;
    while (next.length && !next[next.length - 1].on && Object.keys(next[next.length - 1]).length === 1) next.pop();
    set({ percentiles: next.length ? next : undefined });
  };
  // the slot of a percentile is its place in the list, so the rows fill from the top
  const rows = Array.from({ length: MAX_PERCENTILES }, (_, k) => pct[k]);
  const mark = (k: "outliers" | "mean" | "median") => (m: MarkLook): void => set({ [k]: Object.keys(m).length ? m : undefined } as Partial<BoxLook>);
  return (
    <div style={{ marginTop: 8 }}>
      <MarkRow name="Outliers" mark={look.outliers} def={{ shape: "circle", size: 5 }} on={look.outliers?.on ?? outliersDefault} base={base} onChange={mark("outliers")} />
      <MarkRow name="Mean" mark={look.mean} def={{ shape: "square", size: 6 }} on={look.mean?.on ?? meanDefault} base={base} onChange={mark("mean")} />
      <MarkRow name="Median" mark={look.median} def={{ shape: "circle", size: 6 }} on={!!look.median?.on} base={base} onChange={mark("median")} />
      {rows.map((item, k) => <PercentileRow key={k} slot={k} item={item} base={base} onChange={(v) => setPct(k, v)} />)}
      <div className="qzk-ds-meta" style={{ marginTop: 8 }}>The mean with error bars stays in the graph&rsquo;s own Marks panel; a symbol here is drawn in addition.</div>
    </div>
  );
}
