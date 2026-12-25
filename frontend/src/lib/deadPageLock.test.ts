// BUG-037: a crashed (or silently discarded) tab opened again must not be
// locked out by its own old page. The old page is "gone" when its Web Lock is no longer held.

import { beforeEach, describe, expect, it } from "vitest";

import { createBrowserLockProvider } from "./browserLockProvider";
import { claimPage, type PageLocks } from "./deadPageLock";

const PATH = "browser:autosave";

function fakeLocks() {
  const held = new Set<string>();
  const locks = {
    request: (name: string, hold: () => Promise<never>) => {
      held.add(name);
      void hold();
      return new Promise<never>(() => {});
    },
    query: async () => ({ held: [...held].map((name) => ({ name })) }),
  } as unknown as PageLocks;
  return { locks, held };
}

function memory() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

beforeEach(() => sessionStorage.clear());

/** A page of this tab (shared sessionStorage) on a shared record store, loaded. */
async function page(id: string, storage: ReturnType<typeof memory>, locks: PageLocks) {
  const isDeadPage = claimPage(id, locks);
  await isDeadPage(""); // the startup query has run
  return createBrowserLockProvider(id, { storage, lockRequest: null, isDeadPage });
}

describe("this tab's own dead page", () => {
  it("is cleared on read, so the reload acquires at once", async () => {
    const storage = memory();
    const { locks, held } = fakeLocks();
    await (await page("old", storage, locks)).tryAcquire(PATH);
    held.delete("qz-page:old"); // discarded: no pagehide, the browser drops the lock
    const next = await page("new", storage, locks);
    expect(await next.read(PATH)).toBeNull();
    expect((await next.tryAcquire(PATH)).acquired).toBe(true);
  });

  it("is remembered across a reload made before the lock was engaged", async () => {
    const storage = memory();
    const { locks, held } = fakeLocks();
    await (await page("old", storage, locks)).tryAcquire(PATH);
    held.delete("qz-page:old");
    await page("middle", storage, locks);
    held.delete("qz-page:middle");
    expect(await (await page("new", storage, locks)).read(PATH)).toBeNull();
  });

  it("is left alone while that page is alive (a duplicated tab)", async () => {
    const storage = memory();
    const { locks } = fakeLocks();
    await (await page("old", storage, locks)).tryAcquire(PATH);
    const copy = await page("copy", storage, locks);
    expect((await copy.read(PATH))?.instanceId).toBe("old");
    expect((await copy.tryAcquire(PATH)).acquired).toBe(false);
  });

  it("is not taken by a duplicate when the original is discarded later", async () => {
    const storage = memory();
    const { locks, held } = fakeLocks();
    await (await page("old", storage, locks)).tryAcquire(PATH);
    const copy = await page("copy", storage, locks);
    held.delete("qz-page:old");
    expect((await copy.read(PATH))?.instanceId).toBe("old");
  });

  it("is never another tab's page", async () => {
    const storage = memory();
    const { locks, held } = fakeLocks();
    await (await page("other-tab", storage, locks)).tryAcquire(PATH);
    held.delete("qz-page:other-tab");
    sessionStorage.clear(); // this tab never held it
    expect((await (await page("new", storage, locks)).read(PATH))?.instanceId).toBe("other-tab");
  });

  it("is not reclaimed without Web Locks", async () => {
    sessionStorage.setItem("qz.lock.page", "old");
    expect(await claimPage("new", undefined)("old")).toBe(false);
  });
});
