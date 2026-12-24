// Project writes that are on their way to the desktop bridge, by path.
//
// A project's lock is given up only after its running write has landed or
// failed. Opening another project while a large save was still travelling
// released the lock first; the write then arrived, found no lock, and was
// refused, so the project lost the edit the person had just saved. The desktop
// lock provider waits here before every release (lib/desktopLockProvider.ts).

const running = new Map<string, Set<Promise<unknown>>>();

/** Count `write` as running for `path` until it settles. Returns `write`. */
export function trackProjectWrite<T>(path: string, write: Promise<T>): Promise<T> {
  const writes = running.get(path) ?? new Set<Promise<unknown>>();
  running.set(path, writes);
  writes.add(write);
  const done = (): void => {
    writes.delete(write);
    if (writes.size === 0 && running.get(path) === writes) running.delete(path);
  };
  write.then(done, done);
  return write;
}

/** Resolves once no write to `path` is running, however each one ended. */
export async function projectWritesSettled(path: string): Promise<void> {
  for (let writes = running.get(path); writes && writes.size > 0; writes = running.get(path)) {
    await Promise.allSettled([...writes]);
  }
}
