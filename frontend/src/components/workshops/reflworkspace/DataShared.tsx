// Reflectometry workspace: what every data set shares: the radiation, the x axis, the Q window, the weighting and the resolution.
// The X-ray and neutron switch is for all data: an SLD means something else for each radiation, and the model keeps one SLD for a layer.

import BufferedNumberField from "../../primitives/BufferedNumberField";
import { SegmentedControl } from "../../primitives/SegmentedControl";
import HelpButton from "../../primitives/HelpButton";
import { effectiveWeighting, type ChannelBinding, type FitDataSettings, type XKind } from "../reflectivity/reflFitData";
import { formatNum } from "../reflectivity/reflFitModel";
import type { Radiation } from "./reflWsTypes";

export default function DataShared({
  settings,
  channels,
  lambda,
  radiation,
  onRadiation,
  patch,
  needsLambda = false,
}: {
  settings: FitDataSettings;
  channels: readonly ChannelBinding[];
  lambda: number | null;
  radiation: Radiation;
  onRadiation: (r: Radiation) => void;
  patch: (p: Partial<FitDataSettings>) => void;
  /** An angle offset or a sample broadening is in use: it needs the wavelength whatever the x axis is. */
  needsLambda?: boolean;
}) {
  const allDr = channels.length > 0 && channels.every((c) => c.drCol != null);
  const allDq = channels.length > 0 && channels.every((c) => c.dqCol != null);
  const weighting = effectiveWeighting(settings.weighting, [...channels]);
  return (
    <section className="qzk-wsd-shared" aria-label="All data">
      <div className="qzk-wsd-grid">
        <label className="qzk-field-lbl">Radiation</label>
        <span className="qzk-wsd-line">
          <SegmentedControl<Radiation>
            options={[{ value: "xray", label: "X-ray" }, { value: "neutron", label: "Neutron" }]}
            value={radiation}
            onChange={onRadiation}
          />
          <HelpButton topic="refl-spin" label="radiation and the spin channels" />
        </span>
        <label className="qzk-field-lbl">x axis</label>
        <SegmentedControl<XKind>
          options={[{ value: "q", label: "Q (Å⁻¹)" }, { value: "qnm", label: "Q (nm⁻¹)" }, { value: "twotheta", label: "2θ (deg)" }]}
          value={settings.xKind}
          onChange={(v) => patch({ xKind: v })}
        />
        {(settings.xKind === "twotheta" || needsLambda) && (
          <>
            <label className="qzk-field-lbl" style={{ textTransform: "none" }} title={needsLambda && settings.xKind !== "twotheta" ? "The angle offset and the sample broadening are angles: they need the wavelength of the beam." : undefined}>λ (Å)</label>
            <BufferedNumberField aria-label="wavelength override" value={settings.lambda ?? undefined} placeholder={lambda != null ? formatNum(lambda) : "unknown"} min={0} width={80} onValue={(v) => patch({ lambda: v != null && v > 0 ? v : null })} />
          </>
        )}
        <label className="qzk-field-lbl">Q window (Å⁻¹)</label>
        <span className="qzk-wsd-pair">
          <BufferedNumberField aria-label="Q min" value={settings.qMin ?? undefined} placeholder="min" width={70} onValue={(v) => patch({ qMin: v ?? null })} />
          <span className="qzk-wsd-dash">–</span>
          <BufferedNumberField aria-label="Q max" value={settings.qMax ?? undefined} placeholder="max" width={70} onValue={(v) => patch({ qMax: v ?? null })} />
        </span>
        <label className="qzk-field-lbl">Weighting</label>
        <select aria-label="weighting" className="qz-select" value={weighting} onChange={(e) => patch({ weighting: e.target.value as "dr" | "log" })}>
          <option value="dr" disabled={!allDr}>1/dR (χ²){allDr ? "" : " — needs an error column"}</option>
          <option value="log">log₁₀ R (equal scatter)</option>
        </select>
        <label className="qzk-field-lbl" style={{ textTransform: "none" }}>dQ/Q (1σ)</label>
        <BufferedNumberField aria-label="resolution dQ/Q" value={settings.resolution} min={0} max={0.5} width={70} disabled={allDq} title={allDq ? "every curve uses its resolution column" : "constant resolution for curves without a resolution column; 0 = off"} onValue={(v) => patch({ resolution: v ?? 0 })} />
      </div>
    </section>
  );
}
