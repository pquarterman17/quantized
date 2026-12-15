// Wait for an Origin project import that the backend queued as a job
// (`routes/_originjob.py`): it answers `{job_id}` only when the import outlives
// about a second, so a small project never gets here. Polls the job's stage and
// fraction into `onStage` (the import op's text: "Reading figures 12 of 49 · 45%"),
// then fetches the finished payload. Loaded on demand from `lib/api.ts` /
// `lib/apiLazy.ts`.
//
// An abort cancels the job (the decode stops at its next report) and rejects
// with the same `AbortError` a cancelled `fetch` throws.

import { cancelJob, jobResult, jobStatus } from "../jobs";

/** Poll gap: short enough that a 2-second import is not padded by a full second. */
const POLL_MS = 250;

function aborted(): DOMException {
  return new DOMException("aborted", "AbortError");
}

/** Resolves after `ms`, or rejects the moment `signal` aborts. */
function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(aborted());
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(aborted());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function awaitImportJob<T>(
  jobId: string,
  signal?: AbortSignal,
  onStage?: (stage: string) => void,
): Promise<T> {
  try {
    for (;;) {
      const snap = await jobStatus(jobId);
      if (snap.status === "done") return await jobResult<T>(jobId);
      if (snap.status === "error") throw new Error(snap.error || "import failed");
      if (snap.status === "cancelled") throw aborted();
      if (snap.message) onStage?.(`${snap.message} · ${Math.round(snap.progress * 100)}%`);
      await pause(POLL_MS, signal);
    }
  } catch (err) {
    if (signal?.aborted) await cancelJob(jobId).catch(() => undefined);
    throw err;
  }
}
