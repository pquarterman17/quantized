// "Show values for": one button per data set, in the data set's own colour. The table shows that data set's numbers.
// The two buttons at the end (add or remove a data set) are a stop-gap until the Data tab has its own "+ Data set"; the join drops them.

import type { SetInfo } from "./reflWsCells";
import type { SampleId } from "./reflWsTypes";

export default function ShowValuesFor({
  sets,
  shown,
  onPick,
  onAdd,
  onRemove,
}: {
  sets: SetInfo[];
  shown: SampleId;
  onPick: (id: SampleId) => void;
  onAdd?: () => void;
  onRemove?: (id: SampleId) => void;
}) {
  return (
    <div className="qzk-ws-showfor" role="group" aria-label="Show values for">
      {sets.length > 1 && <span className="qzk-ws-showfor-lbl">Show values for</span>}
      {sets.length > 1 &&
        sets.map((s) => (
          <button key={s.id} type="button" className="qzk-ws-showfor-btn" aria-pressed={s.id === shown} style={{ color: s.colour }} title={`Show the values of ${s.name}`} onClick={() => onPick(s.id)}>
            {s.name}
          </button>
        ))}
      {onAdd && (
        <button type="button" className="qzk-ws-showfor-btn qzk-ws-showfor-add" onClick={onAdd} aria-label="Add a data set" title="Add a data set to the film">
          + Data set
        </button>
      )}
      {onRemove && shown !== "S1" && (
        <button type="button" className="qzk-ws-showfor-btn qzk-ws-showfor-add" onClick={() => onRemove(shown)} aria-label="Remove this data set" title="Remove this data set from the film">
          Remove
        </button>
      )}
    </div>
  );
}
