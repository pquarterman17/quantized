// Model pane: the fit controls of a graded layer's knots, under its graded editor. A knot is a fit
// parameter like a slab value: its value (10⁻⁶ Å⁻²), a free/fixed toggle and its bounds (blank = the
// default bound). They are fixed until the user frees them.

import BufferedNumberField from "../../primitives/BufferedNumberField";
import FitToggle from "./FitToggle";
import { fromShown, toShown } from "./modelPaneView";
import type { WsLayer } from "./reflWsTypes";

export type KnotKind = "sld" | "isld";

export interface KnotEdits {
  value: (id: string, kind: KnotKind, j: number, v: number) => void;
  setting: (id: string, kind: KnotKind, j: number, patch: { vary?: boolean; min?: number; max?: number }) => void;
}

export default function KnotRows({ layer, edits }: { layer: WsLayer; edits: KnotEdits }) {
  const g = layer.graded;
  if (!g) return null;
  const rows: { kind: KnotKind; j: number; value: number }[] = [
    ...g.knots.map((value, j) => ({ kind: "sld" as const, j, value })),
    ...(g.isld ?? []).map((value, j) => ({ kind: "isld" as const, j, value })),
  ];
  return (
    <div className="qzk-ws-bounds" role="group" aria-label={`Knots of ${layer.name}`}>
      <span className="qzk-ds-meta">Knots of {layer.name} (10⁻⁶ Å⁻²)</span>
      {rows.map(({ kind, j, value }) => {
        const s = layer.knotSettings?.[`${kind}${j}`];
        const name = `${layer.name} knot ${j + 1} ${kind === "sld" ? "SLD" : "absorption"}`;
        const vary = s?.vary ?? false;
        return (
          <div key={`${kind}${j}`} className="qzk-ws-bound-row">
            <span className="qzk-ws-bound-name">{kind === "sld" ? "SLD" : "absorption"} {j + 1}</span>
            <BufferedNumberField className="qzk-ws-num" aria-label={`${name} value`} value={toShown("sld", value)} required width={72} onValue={(v) => v !== undefined && edits.value(layer.id, kind, j, fromShown("sld", v))} />
            <FitToggle label={name} vary={vary} onToggle={() => edits.setting(layer.id, kind, j, { vary: !vary })} />
            <BufferedNumberField className="qzk-ws-num" aria-label={`${name} minimum`} placeholder="min" width={64} disabled={!vary} value={s?.min == null ? undefined : toShown("sld", s.min)} onValue={(v) => edits.setting(layer.id, kind, j, { min: v === undefined ? undefined : fromShown("sld", v) })} />
            <BufferedNumberField className="qzk-ws-num" aria-label={`${name} maximum`} placeholder="max" width={64} disabled={!vary} value={s?.max == null ? undefined : toShown("sld", s.max)} onValue={(v) => edits.setting(layer.id, kind, j, { max: v === undefined ? undefined : fromShown("sld", v) })} />
          </div>
        );
      })}
    </div>
  );
}
