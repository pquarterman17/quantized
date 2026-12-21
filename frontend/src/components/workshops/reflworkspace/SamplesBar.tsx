// Model pane: the samples bar. S1..S8 as tabs, add and remove, and the name of
// the selected sample. Choosing a sample only changes which one the rest of the
// workspace highlights; the table always shows every sample's column.

import { Button } from "../../primitives";
import { Pill } from "../../primitives/Pill";
import type { SampleId, WsSample } from "./reflWsTypes";

const MAX_SAMPLES = 8;

export default function SamplesBar({
  samples,
  selected,
  onSelect,
  onAdd,
  onRemove,
  onRename,
}: {
  samples: WsSample[];
  selected: SampleId;
  onSelect: (id: SampleId) => void;
  onAdd: () => void;
  onRemove: (id: SampleId) => void;
  onRename: (id: SampleId, label: string) => void;
}) {
  const current = samples.find((s) => s.id === selected) ?? samples[0];
  return (
    <div className="qzk-ws-samples" role="group" aria-label="Samples">
      {samples.map((s) => (
        <Pill key={s.id} active={s.id === current.id} onClick={() => onSelect(s.id)} title={s.label}>
          {s.id}
        </Pill>
      ))}
      <Button size="sm" onClick={onAdd} disabled={samples.length >= MAX_SAMPLES} aria-label="Add a sample">
        + Sample
      </Button>
      <input
        className="qz-input qzk-ws-sample-name"
        aria-label={`Name of ${current.id}`}
        value={current.label}
        onChange={(e) => onRename(current.id, e.target.value)}
      />
      {current.id !== "S1" && (
        <Button size="sm" onClick={() => onRemove(current.id)} aria-label={`Remove ${current.id}`}>
          Remove
        </Button>
      )}
    </div>
  );
}
