// The posterior sample of the shown fit: submits the job, polls it, cancels it
// (also when the section goes away), and drops an answer for another fit.

import { useEffect, useRef, useState } from "react";

import { submitPosterior, type PosteriorRequest, type PosteriorResponse } from "../../../lib/api/posterior";
import { cancelJob, JobCancelledError, pollJob } from "../../../lib/jobs";
import { useLatestRun } from "../workbench/useLatestRun";

export function usePosterior(request: PosteriorRequest | null) {
  const key = request ? JSON.stringify(request) : "";
  const [run, setRun] = useState<{ key: string; res: PosteriorResponse } | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const begin = useLatestRun("posterior");
  const job = useRef<string | null>(null);
  const alive = useRef(true);
  const stop = () => {
    if (job.current) void cancelJob(job.current).catch(() => undefined); // already finished: nothing to stop
  };
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stop();
    };
  }, []);

  const start = async () => {
    if (!request || busy) return;
    const current = begin();
    setBusy(true);
    setError(null);
    setProgress(null);
    try {
      const { job_id } = await submitPosterior(request);
      job.current = job_id;
      if (!alive.current) return stop();
      const res = await pollJob<PosteriorResponse>(job_id, (f) => { if (current()) setProgress(f); }, 400);
      if (current()) setRun({ key, res });
    } catch (e) {
      if (current() && !(e instanceof JobCancelledError)) setError(e instanceof Error ? e.message : "sampling failed");
    } finally {
      if (current()) {
        job.current = null;
        setBusy(false);
      }
    }
  };

  return { run: run?.res ?? null, stale: run !== null && run.key !== key, busy, progress, error, start, cancel: stop };
}
