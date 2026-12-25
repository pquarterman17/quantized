// Reflectometry workspace: add the model's own curves to the library, without any data. A Q range,
// the number of points and a resolution, then "Simulate R(Q)" and "SLD profile" (each a new dataset,
// to plot on a log-Y axis or export).

import { useState } from "react";

import BufferedNumberField from "../../primitives/BufferedNumberField";
import { useApp } from "../../../store/useApp";
import type { SldPreset } from "../../../lib/types";
import type { WsModel } from "./reflWsTypes";
import { simulateToLibrary, sldProfileToLibrary } from "./reflWsSimulate";
import { useReflWsSettings } from "./useReflWsSettings";
import { Button } from "../../primitives/ButtonSelect";

export default function SimulatePane({ model, presets }: { model: WsModel; presets: SldPreset[] }) {
  const grid = useReflWsSettings((s) => s.grid);
  const setGrid = useReflWsSettings((s) => s.setGrid);
  const setStatus = useApp((s) => s.setStatus);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // These two buttons send the first stack's nuclear layers only (reflWsSimulate): said when the model holds more.
  const leftOut = [
    ...(model.layers.some((l) => l.msld.value !== 0 || Object.values(l.perSample).some((c) => (c?.msld?.value ?? 0) !== 0)) ? ["the magnetic SLD"] : []),
    ...(model.mixture ? ["the second stack"] : []),
  ];
  const go = async (job: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await job();
    } catch (e) {
      const text = e instanceof Error ? e.message : "The simulation failed.";
      setError(text);
      setStatus(text, "warn");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="qzk-wsd" aria-label="Simulate the model">
      <div className="qzk-wsd-grid">
        <label className="qzk-field-lbl">Q range (Å⁻¹)</label>
        <span className="qzk-wsd-pair">
          <BufferedNumberField aria-label="simulate Q min" value={grid.qMin} min={0} width={70} required onValue={(v) => v !== undefined && setGrid({ qMin: v })} />
          <span className="qzk-wsd-dash">–</span>
          <BufferedNumberField aria-label="simulate Q max" value={grid.qMax} min={0} width={70} required onValue={(v) => v !== undefined && setGrid({ qMax: v })} />
        </span>
        <label className="qzk-field-lbl">Points</label>
        <BufferedNumberField aria-label="simulate points" value={grid.nPoints} min={2} width={70} required onValue={(v) => v !== undefined && setGrid({ nPoints: Math.max(2, Math.round(v)) })} />
        <label className="qzk-field-lbl" style={{ textTransform: "none" }}>dQ/Q (1σ)</label>
        <BufferedNumberField aria-label="simulate resolution" value={grid.resolution} min={0} max={0.5} width={70} required onValue={(v) => v !== undefined && setGrid({ resolution: v })} />
      </div>
      {leftOut.length > 0 && <div className="qzk-wsd-note">{`${leftOut.join(" and ")} ${leftOut.length > 1 ? "are" : "is"} not in these curves.`.replace(/^t/, "T")}</div>}
      <div className="qzk-wsr-actions">
        <Button type="button" disabled={busy} onClick={() => void go(() => simulateToLibrary(model, presets, grid))}>
          Simulate R(Q)
        </Button>
        <Button type="button" data-tip="SLD profile" data-tip-desc="Adds the model to the library as a new dataset; view it on a log-Y axis." disabled={busy} onClick={() => void go(() => sldProfileToLibrary(model, presets))}>
          SLD profile
        </Button>
      </div>
      {error && <div className="qzk-wsd-note qzk-wsd-bad" role="alert">{error}</div>}
    </section>
  );
}
