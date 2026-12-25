// Jobs still running when the desktop window is asked to close
// (lib/closeGuard.ts): closing stops them, so the close prompt says which. The
// server's registry is the one list that holds every window's jobs.

import { jobsBeingStarted } from "./jobStarts";
import { plural } from "./plural";

export interface RunningJob {
  id: string;
  status: string;
  progress: number;
  /** The job list's name for it (quantized/jobs.py). */
  label?: string;
  total?: number;
  unit?: string;
}

const ASK_LIMIT_MS = 5_000;
// How long a job asked to stop may take before the window closes anyway.
const STOP_LIMIT_MS = 10_000;
const STOP_POLL_MS = 100;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The jobs waiting or running now, with those whose start is not answered yet; null when the server could not be asked. */
export async function runningJobs(): Promise<RunningJob[] | null> {
  try {
    const answer = await Promise.race([
      fetch("/api/jobs").then(async (r) => (r.ok ? ((await r.json()) as { jobs?: unknown }) : null)),
      pause(ASK_LIMIT_MS).then(() => null),
    ]);
    if (!Array.isArray(answer?.jobs)) return null;
    const listed = (answer.jobs as RunningJob[]).filter((j) => j.status === "pending" || j.status === "running");
    // One that is listed already, though its own answer is still on the way, is not a second job.
    const starting = jobsBeingStarted().filter((label) => !listed.some((j) => j.label === label));
    return [...listed, ...starting.map((label) => ({ id: "", status: "pending", progress: 0, label }))];
  } catch {
    return null;
  }
}

const nameOf = (j: RunningJob) => j.label || "A background job";

function described(j: RunningJob): string {
  if (j.status === "pending") return `${nameOf(j)} (waiting to start)`;
  if (j.total) return `${nameOf(j)} (${Math.round(j.progress * j.total)} of ${j.total} ${j.unit ?? ""})`;
  return j.progress > 0 ? `${nameOf(j)} (${Math.round(j.progress * 100)}%)` : nameOf(j);
}

/** What the close prompt says about them; "" when there is nothing to say. */
export function jobsLine(jobs: RunningJob[] | null): string {
  if (jobs === null) return "Could not check whether a job is still running. Closing stops any that is.";
  if (jobs.length === 0) return "";
  if (jobs.length === 1) {
    const [j] = jobs;
    if (j.status === "pending") return `${nameOf(j)} is still waiting to start. Closing stops it.`;
    const count = described(j).slice(nameOf(j).length);
    return `${nameOf(j)} is still running${count}. Closing stops it.`;
  }
  return `${jobs.length} job${plural(jobs.length)} are not finished: ${jobs.map(described).join(", ")}. Closing stops them.`;
}

/** Ask every unfinished job to stop, and wait (not for ever) until they have. */
export async function stopJobs(): Promise<void> {
  const asked = new Set<string>();
  for (let waited = 0; waited < STOP_LIMIT_MS; waited += STOP_POLL_MS) {
    const jobs = await runningJobs();
    if (!jobs?.length) return;
    // A job still being started has no id yet: it is asked once it is listed.
    const fresh = jobs.filter((j) => j.id && !asked.has(j.id));
    fresh.forEach((j) => asked.add(j.id));
    await Promise.allSettled(fresh.map((j) => fetch(`/api/jobs/${encodeURIComponent(j.id)}/cancel`, { method: "POST" })));
    await pause(STOP_POLL_MS);
  }
}
