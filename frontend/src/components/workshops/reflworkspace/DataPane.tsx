// Reflectometry workspace: which measured curves are fitted, against which
// sample, and how their x axis, Q window and weighting read. Stateless apart
// from the store it edits through callbacks.

import { Select } from "../../primitives";
import HelpButton from "../../primitives/HelpButton";
import BufferedNumberField from "../../primitives/BufferedNumberField";
import { Checkbox } from "../../primitives/Checkbox";
import { IconButton } from "../../primitives/IconButton";
import { SegmentedControl } from "../../primitives/SegmentedControl";
import type { Dataset } from "../../../lib/types";
import type { SampleId, WsData, WsSample } from "./reflWsTypes";
import { effectiveWeighting, MAX_CHANNELS, type ChannelBinding, type FitDataSettings, type Spin, type XKind } from "../reflectivity/reflFitData";
import { formatNum } from "../reflectivity/reflFitModel";
import RowsLeftOutLines from "../analysisselection/RowsLeftOutLines";
import { spinFlipCurves } from "../reflectivity/reflSpinGuard";

const NONE = "__none__";
const SPIN_OPTIONS = [
  { value: "none", label: "unpolarised" },
  { value: "+", label: "spin ++" },
  { value: "-", label: "spin −−" },
  { value: "+-", label: "spin-flip +−" },
  { value: "-+", label: "spin-flip −+" },
];
const cols = (labels: string[], none: boolean): { value: string; label: string }[] => [
  ...(none ? [{ value: NONE, label: "none" }] : []),
  ...labels.map((l, i) => ({ value: String(i), label: l || `col ${i + 1}` })),
];
const colValue = (c: number | null): string => (c == null ? NONE : String(c));
const colFrom = (v: string): number | null => (v === NONE ? null : Number(v));

export interface DataEdits {
  patchChannel: (index: number, patch: Partial<ChannelBinding>) => void;
  setSample: (index: number, sample: SampleId) => void;
  remove: (index: number) => void;
  add: () => void;
  pickDataset: (id: string) => void;
  settings: (patch: Partial<FitDataSettings>) => void;
}

function Row({ d, i, datasets, samples, edits }: { d: WsData; i: number; datasets: Dataset[]; samples: WsSample[]; edits: DataEdits }) {
  const ch = d.channel;
  const labels = datasets.find((x) => x.id === ch.datasetId)?.data.labels ?? [];
  const n = i + 1;
  return (
    <div className="qzk-wsd-row">
      <div className="qzk-wsd-line">
        <Select aria-label={`data set ${n}`} options={datasets.map((x) => ({ value: x.id, label: x.name }))} value={ch.datasetId} onChange={(e) => edits.patchChannel(i, { datasetId: e.target.value })} />
        <Select
          aria-label={`data set ${n} spin`}
          options={SPIN_OPTIONS}
          value={ch.spin}
          onChange={(e) => edits.patchChannel(i, { spin: e.target.value as Spin })}
        />
        {samples.length > 1 && (
          <Select aria-label={`data set ${n} sample`} options={samples.map((s) => ({ value: s.id, label: s.label }))} value={d.sample} onChange={(e) => edits.setSample(i, e.target.value as SampleId)} />
        )}
        <IconButton aria-label={`Remove data set ${n}`} title="Remove data set" onClick={() => edits.remove(i)}>✕</IconButton>
      </div>
      <div className="qzk-wsd-cols">
        <label className="qzk-field-lbl">R</label>
        <Select aria-label={`data set ${n} R column`} options={cols(labels, false)} value={String(ch.rCol)} onChange={(e) => edits.patchChannel(i, { rCol: Number(e.target.value) })} />
        <label className="qzk-field-lbl">dR</label>
        <Select aria-label={`data set ${n} dR column`} options={cols(labels, true)} value={colValue(ch.drCol)} onChange={(e) => edits.patchChannel(i, { drCol: colFrom(e.target.value) })} />
        <label className="qzk-field-lbl">dQ</label>
        <Select aria-label={`data set ${n} dQ column`} options={cols(labels, true)} value={colValue(ch.dqCol)} onChange={(e) => edits.patchChannel(i, { dqCol: colFrom(e.target.value) })} />
        <Checkbox checked={ch.dqIsFwhm} disabled={ch.dqCol == null} onChange={(v) => edits.patchChannel(i, { dqIsFwhm: v })} title="The dQ column is a full width at half maximum">
          dQ is FWHM
        </Checkbox>
      </div>
    </div>
  );
}

export default function DataPane({
  data,
  datasets,
  samples,
  settings,
  lambda,
  scaleNote = null,
  edits,
}: {
  data: WsData[];
  datasets: Dataset[];
  samples: WsSample[];
  settings: FitDataSettings;
  /** The wavelength 2θ converts with, or null when unknown. */
  lambda: number | null;
  /** Why the scale is not set from the files, or null. */
  scaleNote?: string | null;
  edits: DataEdits;
}) {
  if (datasets.length === 0) return <div className="qzk-wsd-note" role="note">Import a reflectivity data set to fit the model to it.</div>;
  const channels = data.map((d) => d.channel);
  const allDr = channels.length > 0 && channels.every((c) => c.drCol != null);
  const allDq = channels.length > 0 && channels.every((c) => c.dqCol != null);
  const flips = [...new Set(channels.map((c) => c.datasetId))].flatMap((id) => {
    const d = datasets.find((x) => x.id === id);
    return d ? spinFlipCurves(d.data.metadata, d.data.labels ?? []) : [];
  });
  const weighting = effectiveWeighting(settings.weighting, channels);
  return (
    <section className="qzk-wsd" aria-label="Data">
      {data.length === 0 ? (
        <Select aria-label="data set to fit" options={[{ value: "", label: "Choose a data set…" }, ...datasets.map((x) => ({ value: x.id, label: x.name }))]} value="" onChange={(e) => e.target.value && edits.pickDataset(e.target.value)} />
      ) : (
        data.map((d, i) => <Row key={i} d={d} i={i} datasets={datasets} samples={samples} edits={edits} />)
      )}
      {/* The fit reads each data set's analysis view: excluded and filtered-out rows are left out, then the Q window narrows it. */}
      <RowsLeftOutLines ids={[...new Set(channels.map((c) => c.datasetId))]} />
      {data.length > 0 && (
        <div className="qzk-wsd-line">
          <button type="button" className="qz-btn" disabled={data.length >= MAX_CHANNELS} onClick={edits.add}>
            Add data set
          </button>
          <HelpButton topic="refl-spin" label="the spin channels" />
        </div>
      )}
      <div className="qzk-wsd-grid">
        <label className="qzk-field-lbl">x axis</label>
        <SegmentedControl<XKind>
          options={[{ value: "q", label: "Q (Å⁻¹)" }, { value: "qnm", label: "Q (nm⁻¹)" }, { value: "twotheta", label: "2θ (deg)" }]}
          value={settings.xKind}
          onChange={(v) => edits.settings({ xKind: v })}
        />
        {settings.xKind === "twotheta" && (
          <>
            <label className="qzk-field-lbl" style={{ textTransform: "none" }}>λ (Å)</label>
            <BufferedNumberField aria-label="wavelength override" value={settings.lambda ?? undefined} placeholder={lambda != null ? formatNum(lambda) : "unknown"} min={0} width={80} onValue={(v) => edits.settings({ lambda: v != null && v > 0 ? v : null })} />
          </>
        )}
        <label className="qzk-field-lbl">Q window (Å⁻¹)</label>
        <span className="qzk-wsd-pair">
          <BufferedNumberField aria-label="Q min" value={settings.qMin ?? undefined} placeholder="min" width={70} onValue={(v) => edits.settings({ qMin: v ?? null })} />
          <span className="qzk-wsd-dash">–</span>
          <BufferedNumberField aria-label="Q max" value={settings.qMax ?? undefined} placeholder="max" width={70} onValue={(v) => edits.settings({ qMax: v ?? null })} />
        </span>
        <label className="qzk-field-lbl">Weighting</label>
        <select aria-label="weighting" className="qz-select" value={weighting} onChange={(e) => edits.settings({ weighting: e.target.value as "dr" | "log" })}>
          <option value="dr" disabled={!allDr}>1/dR (χ²){allDr ? "" : " — needs a dR column"}</option>
          <option value="log">log₁₀ R (equal scatter)</option>
        </select>
        <label className="qzk-field-lbl" style={{ textTransform: "none" }}>dQ/Q (1σ)</label>
        <BufferedNumberField aria-label="resolution dQ/Q" value={settings.resolution} min={0} max={0.5} width={70} disabled={allDq} title={allDq ? "every data set uses its dQ column" : "constant resolution for data sets without a dQ column; 0 = off"} onValue={(v) => edits.settings({ resolution: v ?? 0 })} />
      </div>
      {flips.length > 0 && (
        <div className="qzk-wsd-note" role="note">
          Choose +− or −+ for {[...new Set(flips)].join(", ")}: the file does not say which it is
        </div>
      )}
      {scaleNote && <div className="qzk-wsd-note" role="note">{scaleNote}</div>}
      {settings.xKind === "twotheta" && lambda == null && (
        <div className="qzk-wsd-note qzk-wsd-bad" role="alert">Wavelength unknown: enter λ to convert 2θ to Q.</div>
      )}
    </section>
  );
}
