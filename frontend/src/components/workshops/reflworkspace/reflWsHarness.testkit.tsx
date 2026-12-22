// Test support only: the workspace session as the old fit tests drove the legacy hooks. `useBoth` hands back
// the pieces the earlier tests read (`refl.presets`, `fit.run`, `fit.dream`, `fit.liveRecord`, `fit.history`);
// `Harness` is the whole workspace.

import ReflWorkspace from "./ReflWorkspace";
import { useReflWsSession } from "./useReflWsSession";

export function useBoth() {
  const s = useReflWsSession();
  return {
    session: s,
    refl: { presets: s.presets },
    fit: {
      run: s.run.run,
      cancel: s.run.cancel,
      dream: s.run.dream,
      history: s.run.history,
      liveRecord: s.run.liveRecord,
      result: s.run.result,
      busy: s.run.busy,
      error: s.run.error,
      stale: s.run.stale,
      addCurves: s.run.addCurves,
      sendToFigure: s.run.sendToFigure,
    },
  };
}

export function Harness() {
  return <ReflWorkspace onClose={() => undefined} />;
}
