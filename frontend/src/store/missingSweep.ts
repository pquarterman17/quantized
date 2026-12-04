// Keeps a missing-value code true after the data changes (W22). A typed or pasted -9999, a fill, an import appended,
// a Text > Number conversion or an Undo can put the code's number into a cell AFTER the code was set; the subscriber
// stores such a cell as missing (lib/missingCodes.ts), so no reader ever sees a code as a measurement. It reads only
// datasets whose `data` object is new since the last pass and that have a numeric code (one pass over those columns),
// and it never records history: the write that put the number there is the user's undo step.

import { sweepData } from "../lib/missingCodes";
import type { Dataset } from "../lib/types";
import { useApp } from "./useApp";

const seen = new WeakSet<object>();
let installed = false;

/** `d` with its codes applied, the same object when nothing changes or its data was already swept. */
function sweepDataset(d: Dataset): Dataset {
  if (!d.columnProps || seen.has(d.data) || !Object.values(d.columnProps).some((p) => p.missing?.some((m) => typeof m === "number"))) return d;
  const data = sweepData(d);
  seen.add(d.data);
  seen.add(data);
  return data === d.data ? d : { ...d, data };
}

/** Sweep every dataset now (the state is replaced only when one changed). */
export function sweepAll(): void {
  const s = useApp.getState();
  const next = s.datasets.map(sweepDataset);
  if (next.some((d, i) => d !== s.datasets[i])) useApp.setState({ datasets: next });
}

/** Install the subscriber once (the sanitizer of a file with codes, and the Missing-value dialog, call this). */
export function installMissingSweep(): void {
  if (!installed) {
    installed = true;
    useApp.subscribe((s, prev) => {
      if (s.datasets !== prev.datasets) sweepAll();
    });
  }
  sweepAll();
}
