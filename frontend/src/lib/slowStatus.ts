// Say so when a step the person is waiting on is slow. A file on a network
// address that does not answer can take most of a minute to be looked at, and
// a status line that says nothing reads as a click that did nothing.

export interface StatusLine {
  status: string;
  setStatus: (status: string) => void;
}

export const SLOW_AFTER_MS = 1000;

/** What the status line says while a file's drive or share is being asked. */
export const CHECKING_DRIVE = "Checking the drive…";

/** `work`'s result. Once it has taken `afterMs`, `message` goes in the status
 *  line; when `work` ends it is taken away again, unless something else was
 *  said meanwhile. Nothing here waits on `work`: the window stays usable. */
export async function sayWhileSlow<T>(
  work: Promise<T>,
  message: string,
  line: () => StatusLine,
  afterMs = SLOW_AFTER_MS,
): Promise<T> {
  const timer = setTimeout(() => line().setStatus(message), afterMs);
  try {
    return await work;
  } finally {
    clearTimeout(timer);
    if (line().status === message) line().setStatus("");
  }
}
