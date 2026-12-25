// The browser project lock left by THIS tab's own earlier page. A discarded or
// crashed page never ran its `pagehide` release, so without this the reload the
// user makes of their own tab would open read-only (BUG-037).
//
// Two conditions, both required: the holder is one of this tab's earlier pages
// (sessionStorage, which a duplicated tab also copies), and that page is gone
// (every live page holds a Web Lock named after it, which the browser drops
// with the page). Without Web Locks nothing is reclaimed.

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
  let earlier: string[];
  try {
    earlier = (sessionStorage.getItem(LOCK_PAGE_KEY) ?? "").split(",").filter((id) => id && id !== instanceId);
    sessionStorage.setItem(LOCK_PAGE_KEY, [...earlier, instanceId].slice(-KEEP).join(","));
    void locks.request(PREFIX + instanceId, () => new Promise<never>(() => {})).catch(() => {});
  } catch {
    return never;
  }
  return async (holder) => {
    if (!earlier.includes(holder)) return false;
    try {
      const { held = [] } = await locks.query();
      return !held.some((lock) => lock.name === PREFIX + holder);
    } catch {
      return false;
    }
  };
}
