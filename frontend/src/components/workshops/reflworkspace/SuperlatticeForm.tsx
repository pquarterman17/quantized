// Model pane: the inline superlattice form under the layer table. One line per layer of the period (material,
// thickness, roughness), two to start with, a repeat count, and Insert, which puts the period in where "Add layer"
// would. It shows the period and the total thickness as you type. Not a dialog: it sits in the pane.

import { useMemo, useState } from "react";

import type { SldPreset } from "../../../lib/types";
import { MAX_REPEAT_COUNT } from "../../../lib/reflWsRepeat";
import { Button } from "../../primitives";
import BufferedNumberField from "../../primitives/BufferedNumberField";
import HelpButton from "../../primitives/HelpButton";
import { IconButton } from "../../primitives/IconButton";
import { fromLegacy } from "./reflWsFromLegacy";
import type { Radiation, WsLayer } from "./reflWsTypes";
import Icon from "../../../lib/Icon";
import { MINUS, PLUS } from "../../../lib/glyphPaths";

interface Line {
  key: number;
  material: string;
  thickness: number;
  roughness: number;
}

/** Two sensible starting materials from the list (Nickel and Titanium when the list has them). */
function starts(presets: SldPreset[]): [string, string] {
  const has = (n: string): boolean => presets.some((p) => p.name === n);
  const a = has("Nickel") ? "Nickel" : (presets[0]?.name ?? "");
  const b = has("Titanium") ? "Titanium" : (presets.find((p) => p.name !== a)?.name ?? a);
  return [a, b];
}

/** The period as model rows (no ambient, no substrate): each takes its material's SLD for the radiation. */
export function periodLayers(lines: readonly Pick<Line, "material" | "thickness" | "roughness">[], presets: SldPreset[], radiation: Radiation): WsLayer[] {
  const rows = [
    { preset: "Air / Vacuum", thickness: 0, roughness: 0, sld: 0 },
    ...lines.map((l) => ({ preset: l.material, thickness: l.thickness, roughness: l.roughness, sld: 0 })),
    { preset: "Silicon", thickness: 0, roughness: 3, sld: 0 },
  ];
  return fromLegacy({ layers: rows, presets, radiation }).layers.slice(1, -1);
}

export default function SuperlatticeForm({
  presets,
  radiation,
  error,
  onInsert,
  onCancel,
}: {
  presets: SldPreset[];
  radiation: Radiation;
  /** Why the last Insert was refused. */
  error: string | null;
  onInsert: (period: WsLayer[], count: number) => void;
  onCancel: () => void;
}) {
  const [a, b] = starts(presets);
  const [lines, setLines] = useState<Line[]>([
    { key: 1, material: a, thickness: 30, roughness: 3 },
    { key: 2, material: b, thickness: 15, roughness: 3 },
  ]);
  const [count, setCount] = useState(20);
  const period = useMemo(() => lines.reduce((s, l) => s + l.thickness, 0), [lines]);
  const patch = (key: number, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const fmt = (v: number): string => String(Number(v.toPrecision(6)));

  return (
    <div className="qzk-ws-sform" role="group" aria-label="Insert a superlattice" onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onCancel())}>
      <div className="qzk-ws-sform-head">
        <strong>Superlattice</strong>
        <HelpButton topic="refl-repeat" label="repeated layers" />
      </div>
      <div className="qzk-ws-sform-grid">
        <span className="qzk-ws-sform-lbl">Material</span>
        <span className="qzk-ws-sform-lbl">d (Å)</span>
        <span className="qzk-ws-sform-lbl">σ (Å)</span>
        <span />
        {lines.map((l, i) => (
          <div key={l.key} className="qzk-ws-sform-row">
            <select className="qz-select" aria-label={`Material of layer ${i + 1} of the period`} value={l.material} onChange={(e) => patch(l.key, { material: e.target.value })}>
              {presets.map((p) => (
                <option key={p.name} value={p.name}>{p.name}</option>
              ))}
            </select>
            <BufferedNumberField className="qzk-ws-num" aria-label={`Thickness of layer ${i + 1} of the period`} value={l.thickness} min={0.1} required width={56} onValue={(v) => v !== undefined && patch(l.key, { thickness: v })} />
            <BufferedNumberField className="qzk-ws-num" aria-label={`Roughness of layer ${i + 1} of the period`} value={l.roughness} min={0} required width={48} onValue={(v) => v !== undefined && patch(l.key, { roughness: v })} />
            <IconButton label={`Remove layer ${i + 1} of the period`} description="Remove this layer from the period" disabled={lines.length <= 1} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
              <Icon d={MINUS} />
            </IconButton>
          </div>
        ))}
      </div>
      <div className="qzk-ws-sform-foot">
        <Button size="sm" onClick={() => setLines((ls) => [...ls, { key: Math.max(0, ...ls.map((x) => x.key)) + 1, material: ls[ls.length - 1]?.material ?? a, thickness: 20, roughness: 3 }])}>
          <span><Icon d={PLUS} label="Add" /> Layer in the period</span>
        </Button>
        <label className="qzk-ws-sform-count">
          Repeat
          <BufferedNumberField className="qzk-ws-num" aria-label="Repeat count" value={count} min={1} max={MAX_REPEAT_COUNT} required width={52} onValue={(v) => v !== undefined && setCount(Math.round(v))} />
          times
        </label>
      </div>
      <div className="qzk-ws-sform-sum" aria-live="polite">
        Period {fmt(period)} Å, total {fmt(period * count)} Å
      </div>
      {error && <div className="qzk-wsd-note qzk-wsd-bad" role="alert">{error}</div>}
      <div className="qzk-ws-sform-foot">
        <Button size="sm" variant="primary" disabled={lines.length === 0 || presets.length === 0} onClick={() => onInsert(periodLayers(lines, presets, radiation), count)}>
          Insert
        </Button>
        <Button size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
