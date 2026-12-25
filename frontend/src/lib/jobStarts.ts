// Jobs asked for whose start the server has not answered yet: they are in no
// job list, but closing the window would lose them (lib/closeJobs.ts). A start
// can wait seconds behind other requests, e.g. Convert files' own previews.

const waiting = new Map<symbol, string>();

/** Run `start` (the request that queues a job) as `label` until it is answered. */
export async function startingJob<T>(label: string, start: () => Promise<T>): Promise<T> {
  const key = Symbol(label);
  waiting.set(key, label);
  try {
    return await start();
  } finally {
    waiting.delete(key);
  }
}

export const jobsBeingStarted = (): string[] => [...waiting.values()];
