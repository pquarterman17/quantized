// Reflectometry workspace: the Run / Cancel button. It sits in the workspace header so it is always in reach; the options of a
// run are RunOptions (the band under the header), the state is useReflWsRun's.

import type { ReflWsRun } from "./useReflWsRun";

export function RunButton({ run, canRun, whyNot }: { run: ReflWsRun; canRun: boolean; whyNot?: string | null }) {
  return run.busy ? (
    <button type="button" className="qz-btn" onClick={run.cancel}>
      Cancel
    </button>
  ) : (
    <button type="button" className="qz-btn qz-btn-primary" disabled={!canRun} title={whyNot ?? undefined} onClick={() => void run.run()}>
      Run fit
    </button>
  );
}
