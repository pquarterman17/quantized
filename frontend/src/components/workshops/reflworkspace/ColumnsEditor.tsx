// Reflectometry workspace: which columns of a file are a cross section's reflectivity, its error and its resolution. Plain names;
// the file's own labels are the choices.

import { Select } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import type { Dataset } from "../../../lib/types";
import type { ChannelBinding } from "../reflectivity/reflFitData";

const NONE = "__none__";
const cols = (labels: string[], none: boolean): { value: string; label: string }[] => [
  ...(none ? [{ value: NONE, label: "none" }] : []),
  ...labels.map((l, i) => ({ value: String(i), label: l || `col ${i + 1}` })),
];
const colValue = (c: number | null): string => (c == null ? NONE : String(c));
const colFrom = (v: string): number | null => (v === NONE ? null : Number(v));

export default function ColumnsEditor({
  binding,
  datasets,
  name,
  patch,
}: {
  binding: ChannelBinding;
  datasets: readonly Dataset[];
  /** For the accessible names: "R1 ++". */
  name: string;
  patch: (p: Partial<ChannelBinding>) => void;
}) {
  const labels = datasets.find((x) => x.id === binding.datasetId)?.data.labels ?? [];
  return (
    <div className="qzk-wsd-cols">
      <label className="qzk-field-lbl">Reflectivity</label>
      <Select aria-label={`${name} reflectivity column`} options={cols(labels, false)} value={String(binding.rCol)} onChange={(e) => patch({ rCol: Number(e.target.value) })} />
      <label className="qzk-field-lbl">Error</label>
      <Select aria-label={`${name} error column`} options={cols(labels, true)} value={colValue(binding.drCol)} onChange={(e) => patch({ drCol: colFrom(e.target.value) })} />
      <label className="qzk-field-lbl">Resolution</label>
      <Select aria-label={`${name} resolution column`} options={cols(labels, true)} value={colValue(binding.dqCol)} onChange={(e) => patch({ dqCol: colFrom(e.target.value) })} />
      <Checkbox checked={binding.dqIsFwhm} disabled={binding.dqCol == null} onChange={(v) => patch({ dqIsFwhm: v })} title="The resolution column is a full width at half maximum, not a standard deviation.">
        Resolution is FWHM
      </Checkbox>
    </div>
  );
}
