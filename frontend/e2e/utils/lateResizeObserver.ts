// Holds a resize race open on every run: ResizeObserver callbacks arrive 400 ms
// late. As with the real one, nothing arrives for a target after `unobserve` or
// `disconnect`. Undelivered batches are counted in `window.__roPending`.

import type { Page } from "@playwright/test";

export async function delayResizeObservers(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __roPending: number };
    w.__roPending = 0;
    const Native = window.ResizeObserver;
    window.ResizeObserver = class extends Native {
      unobserve: (target: Element) => void;
      disconnect: () => void;
      constructor(cb: ResizeObserverCallback) {
        const queued = new Set<{ entries: ResizeObserverEntry[] }>();
        super((entries, obs) => {
          const batch = { entries };
          queued.add(batch);
          w.__roPending++;
          setTimeout(() => {
            w.__roPending--;
            queued.delete(batch);
            if (batch.entries.length) cb(batch.entries, obs);
          }, 400);
        });
        this.unobserve = (target) => {
          Native.prototype.unobserve.call(this, target);
          for (const b of queued) b.entries = b.entries.filter((e) => e.target !== target);
        };
        this.disconnect = () => {
          Native.prototype.disconnect.call(this);
          for (const b of queued) b.entries = [];
        };
      }
    };
  });
}
