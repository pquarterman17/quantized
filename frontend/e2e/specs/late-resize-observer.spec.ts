// The delayed ResizeObserver of layout-fit.spec.ts must still behave like one:
// nothing is delivered for a target after unobserve() or disconnect().

import { expect, test } from "@playwright/test";

import { delayResizeObservers } from "../utils/lateResizeObserver";

test("a delayed ResizeObserver honours unobserve and disconnect", async ({ page }) => {
  await delayResizeObservers(page);
  await page.goto("about:blank");
  const got = await page.evaluate(async () => {
    const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
    const box = (id: string) => {
      const el = document.body.appendChild(document.createElement("div"));
      el.id = id;
      el.style.height = "10px";
      return el;
    };
    const seen: Record<string, string[]> = { kept: [], unobserved: [], disconnected: [] };
    const observer = (name: string) => new ResizeObserver((es) => seen[name].push(...es.map((e) => e.target.id)));
    const a = box("a");
    const b = box("b");
    const kept = observer("kept");
    const unobserved = observer("unobserved");
    const disconnected = observer("disconnected");
    for (const o of [kept, unobserved, disconnected]) for (const el of [a, b]) o.observe(el);
    await wait(100); // the first batch is queued, not yet delivered
    unobserved.unobserve(a);
    disconnected.disconnect();
    await wait(600);
    return { seen, pending: (window as unknown as { __roPending: number }).__roPending };
  });
  expect(got.seen).toEqual({ kept: ["a", "b"], unobserved: ["b"], disconnected: [] });
  expect(got.pending).toBe(0);
});
