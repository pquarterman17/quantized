// The settings: the few that matter in view, the rest under More. A blank field
// means the automatic value, shown faintly in it.

import { useState } from "react";

import type { ReflMapDetails } from "../../../lib/api/reflMap";
import { Button, Select } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import { NumberField } from "../../primitives/NumberField";
import { SegmentedControl } from "../../primitives/SegmentedControl";
import { footprintMissing, type BandGeometry, type Form } from "./reflMapModel";

const RESOLUTION = [
  { value: "auto", label: "From the beam in the map" },
  { value: "slits", label: "From the slit" },
  { value: "given", label: "Angle spread I give" },
  { value: "none", label: "None" },
];

type TextKey = { [K in keyof Form]: Form[K] extends string ? K : never }[keyof Form];

export default function SettingsPanel({ form, patch, geo, ridge }: {
  form: Form;
  patch: (p: Partial<Form>) => void;
  geo: BandGeometry | null;
  ridge: ReflMapDetails["ridge"] | null;
}) {
  const [more, setMore] = useState(false);
  const field = (key: TextKey, label: string, tip: string, unit?: string, auto?: number, width = 64) => (
    <label className="qzk-rm-field" title={tip}>
      <span>{label}</span>
      <NumberField aria-label={label} value={form[key]} unit={unit} width={width} placeholder={auto !== undefined ? String(Number(auto.toFixed(3))) : ""} onChange={(v) => patch({ [key]: v })} />
    </label>
  );
  const found = ridge ? `${ridge.theta_offset_deg.toFixed(3)}°` : "…";
  return (
    <div className="qzk-rm-settings">
      <div className="qzk-rm-row">
        {field("band", "Band ±", "Half width of the summed band, in degrees of 2θ.", "°", geo?.half)}
        <div className="qzk-rm-field" title="How the background under the band is estimated from the two windows.">
          <span>Background</span>
          <SegmentedControl aria-label="Background" options={[{ value: "line", label: "Line" }, { value: "mean", label: "Flat" }]} value={form.background} onChange={(v) => patch({ background: v })} />
        </div>
        {field("directBeam", "Direct beam", "Counts per second of the direct beam; R is divided by it.", "counts/s", undefined, 84)}
        {field("deadTime", "Dead time", "The detector's dead time per channel; blank applies no correction.", "µs")}
      </div>
      <div className="qzk-rm-row">
        <Checkbox checked={form.footprint} onChange={(c) => patch({ footprint: c })} title="Divide by the part of the beam that lands on the sample.">Footprint</Checkbox>
        {form.footprint && (
          <>
            {field("beamWidth", "Beam", "Beam width.", "mm")}
            {field("sampleLength", "Sample", "Sample length along the beam.", "mm")}
            {footprintMissing(form) && <span className="qzk-rm-warn" role="status">{footprintMissing(form)}</span>}
          </>
        )}
      </div>
      <div className="qzk-rm-row">
        <span title="Half the shift of the beam from 2θ = 2ω: the sample angle error it implies if the detector zero is right.">Angle offset: found {found}</span>
        <Checkbox checked={form.applyOffset} onChange={(c) => patch({ applyOffset: c })} title="Add the found offset to every sample angle.">Apply</Checkbox>
        <Button size="sm" aria-expanded={more} onClick={() => setMore(!more)} title="Settings that are rarely needed.">{more ? "Less" : "More"}</Button>
      </div>
      {more && (
        <div className="qzk-rm-row qzk-rm-more" role="group" aria-label="More settings">
          {field("gap", "Gap", "Space between the band and each window.", "°", geo?.gap)}
          {field("window", "Window", "Width of each background window.", "°", geo?.win)}
          {field("minError", "Smallest error", "No point gets an error below this share of R; blank is off.", "%")}
          {field("ridgeOffset", "Beam position", "Where the beam sits in 2θ − 2ω, if the automatic one is wrong.", "°")}
          {field("maxOffset", "Search range", "How far from 2θ = 2ω the beam is looked for.", "°", 0.3)}
          {field("directBeamErr", "Direct beam error", "Uncertainty of the direct beam; it scales the whole curve and is not in dR.", "counts/s", undefined, 72)}
          {field("wavelength", "Wavelength", "Blank uses the file's Kα1.", "Å")}
          <label className="qzk-rm-field" title="Where dQ comes from."><span>Resolution</span>
            <Select aria-label="Resolution" options={RESOLUTION} value={form.resolution} onChange={(e) => patch({ resolution: e.target.value as Form["resolution"] })} />
          </label>
          {form.resolution === "given" && field("divergence", "Angle spread", "Spread of the incident angle, one standard deviation.", "°")}
          {form.footprint && (
            <label className="qzk-rm-field" title="Shape of the beam, for the footprint."><span>Beam shape</span>
              <Select aria-label="Beam shape" options={[{ value: "tophat", label: "Flat" }, { value: "gaussian", label: "Gaussian" }]} value={form.profile} onChange={(e) => patch({ profile: e.target.value as Form["profile"] })} />
            </label>
          )}
          <Checkbox checked={form.followTrend} onChange={(c) => patch({ followTrend: c })} title="Tilt the band with a beam that drifts with angle.">Follow a bent sample</Checkbox>
          <Checkbox checked={form.maskBeam} onChange={(c) => patch({ maskBeam: c })} title="Leave out a direct-beam spike seen in the strips.">Mask direct beam</Checkbox>
        </div>
      )}
    </div>
  );
}
