// Reflectometry workspace: the scale and the background every curve shares. Each has its value, a
// free/fixed toggle and its bounds (blank = the default bound). Only the background is free at first:
// left fixed, an unmodelled floor is absorbed by the layer values instead (reflFitModel.defaultVary).

import BufferedNumberField from "../../primitives/BufferedNumberField";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import FitToggle from "./FitToggle";
import type { WsParam } from "./reflWsTypes";
import { scaleFromFile } from "./reflWsScaleSeed";

function Row({ field, label, p, note }: { field: "scale" | "background"; label: string; p: WsParam; note?: string | null }) {
  const set = (patch: Partial<WsParam>): void => useReflWorkspace.getState().setGlobal(field, patch);
  return (
    <>
    <tr>
      <th scope="row" className="qzk-ws-name">{label}</th>
      <td>
        <span className="qzk-ws-cell">
          <BufferedNumberField className="qzk-ws-num" aria-label={`${label} value`} value={p.value} required width={84} title={String(p.value)} onValue={(v) => v !== undefined && set({ value: v })} />
          <FitToggle label={label} vary={p.vary} onToggle={() => set({ vary: !p.vary })} />
        </span>
      </td>
      <td>
        <BufferedNumberField className="qzk-ws-num" aria-label={`${label} minimum`} placeholder="min" value={p.min ?? undefined} width={84} disabled={!p.vary} onValue={(v) => set({ min: v ?? null })} />
      </td>
      <td>
        <BufferedNumberField className="qzk-ws-num" aria-label={`${label} maximum`} placeholder="max" value={p.max ?? undefined} width={84} disabled={!p.vary} onValue={(v) => set({ max: v ?? null })} />
      </td>
    </tr>
    {note && (
      <tr>
        <td colSpan={4} className="qzk-ws-seed" role="note">{note}</td>
      </tr>
    )}
    </>
  );
}

export default function GlobalsPane() {
  const g = useReflWorkspace((s) => s.model?.globals);
  const fromFile = useReflWorkspace((s) => scaleFromFile(s.model));
  if (!g) return null;
  return (
    <section className="qzk-ws-model" aria-label="Scale and background">
      <div className="qzk-ws-head"><h3>Scale and background</h3></div>
      <div className="qzk-ws-tablewrap qzk-ws-globalswrap">
        <table className="qzk-ws-table" aria-label="Scale and background values">
          <thead><tr><th scope="col" /><th scope="col">value</th><th scope="col">min</th><th scope="col">max</th></tr></thead>
          <tbody>
            <Row field="scale" label="Scale" p={g.scale} note={fromFile} />
            <Row field="background" label="Background" p={g.background} />
          </tbody>
        </table>
      </div>
    </section>
  );
}
