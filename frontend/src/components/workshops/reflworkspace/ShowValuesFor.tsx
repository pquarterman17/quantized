// "Show values for": one button per data set that has cross sections, in the data set's own colour. The table shows that data
// set's numbers. With one data set there is nothing to pick.

import type { SetInfo } from "./reflWsCells";
import type { SampleId } from "./reflWsTypes";

export default function ShowValuesFor({ sets, shown, onPick }: { sets: SetInfo[]; shown: SampleId; onPick: (id: SampleId) => void }) {
  if (sets.length < 2) return null;
  return (
    <div className="qzk-ws-showfor" role="group" aria-label="Show values for">
      <span className="qzk-ws-showfor-lbl">Show values for</span>
      {sets.map((s) => (
        <button key={s.id} type="button" className="qzk-ws-showfor-btn" aria-pressed={s.id === shown} style={{ color: s.colour }} title={`Show the values of ${s.name}`} onClick={() => onPick(s.id)}>
          {s.name}
        </button>
      ))}
    </div>
  );
}
