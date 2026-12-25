// Reflectometry workspace: the Run / Cancel button. It sits in the workspace header so it is always in reach; the options of a
// run are RunOptions (the band under the header), the state is useReflWsRun's.

import type { ReflWsRun } from "./useReflWsRun";
import { Button } from "../../primitives/ButtonSelect";

export function RunButton({ run, canRun, whyNot }: { run: ReflWsRun; canRun: boolean; whyNot?: string | null }) {
  return run.busy ? (
    <Button type="button" onClick={run.cancel}>
      Cancel
    </Button>
  ) : (
    <Button type="button" variant="primary" disabled={!canRun} title={whyNot ?? undefined} onClick={() => void run.run()}>
      Run fit
    </Button>
  );
}
