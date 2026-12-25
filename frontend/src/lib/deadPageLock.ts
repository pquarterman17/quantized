// The browser project lock left by THIS tab's own earlier page. A crashed page
// (or one discarded without `pagehide`) never ran its release, so without this
// the reload the user makes of their own tab would open read-only (BUG-037).
//
// The holder must be one of this tab's earlier pages (sessionStorage) AND
// already gone when this page loaded. A duplicated tab copies sessionStorage;
// an original alive at that moment is never taken over, even if the browser
// discards it later. (A duplicate of an already discarded tab does reclaim: the
// discarded page holds no state of its own.) Every live page holds a Web Lock named after it,
// which the browser drops with the page. Without Web Locks nothing is reclaimed.

export const LOCK_PAGE_KEY = "qz.lock.page";
const PREFIX = "qz-page:";
const KEEP = 5; // earlier pages remembered, for reloads made before the lock was engaged

export type PageLocks = Pick<LockManager, "request" | "query">;

export function claimPage(
  instanceId: string,
  locks: PageLocks | undefined = globalThis.navigator?.locks,
): (holder: string) => Promise<boolean> {
  const never = async () => false;
  if (!locks?.query) return never;
  const stored = () => (sessionStorage.getItem(LOCK_PAGE_KEY) ?? "").split(",").filter((id) => id && id !== instanceId);
  const keep = (ids: string[]) => sessionStorage.setItem(LOCK_PAGE_KEY, ids.slice(-KEEP).join(","));
  const gone = (async () => {
    const earlier = stored();
    const { held = [] } = await locks.query();
    const alive = new Set(held.map((lock) => lock.name));
    const dead = earlier.filter((id) => !alive.has(PREFIX + id));
    keep(dead);
    // Recorded only once its liveness lock is granted: a page without one
    // would look dead to a duplicate.
    void locks
      .request(PREFIX + instanceId, () => {
        keep([...stored(), instanceId]);
        return new Promise<never>(() => {});
      })
      .catch(() => {});
    return dead;
  })().catch((): string[] => []);
  return async (holder) => (await gone).includes(holder);
}
