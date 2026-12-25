// BUG-037: an armed server stops quickly only when a page says it is closing,
// so a real browser closing (or reloading) a page must get that message out
// before the socket drops. jsdom cannot show that, and Playwright does not
// report frames a closing page sends, so this asks the server: each test starts
// its own `qz` with auto-shutdown armed and watches whether it stops.

import { expect, test, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { gotoApp } from "../utils/harness";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

let server: ChildProcess;
let origin: string;
let said: string;

const freePort = () =>
  new Promise<number>((resolve) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });

test.beforeEach(async () => {
  test.setTimeout(120_000); // a cold server import
  const port = await freePort();
  origin = `http://127.0.0.1:${port}`;
  said = "";
  server = spawn("uv", ["run", "--no-sync", "qz", "--no-browser", "--port", String(port)], {
    cwd: ROOT,
    env: { ...process.env, QZ_AUTO_SHUTDOWN: "1" },
  });
  server.stdout?.on("data", (d) => (said += String(d)));
  await expect
    .poll(() => fetch(`${origin}/api/health`).then((r) => r.ok, () => false), { timeout: 60_000 })
    .toBe(true);
});

test.afterEach(() => void server.kill());

/** Open the app and wait until this page has introduced itself. */
async function openApp(page: Page): Promise<void> {
  const hello = new Promise<void>((resolve) =>
    page.on("websocket", (ws) =>
      ws.on("framesent", (f) => {
        if (String(f.payload).startsWith("hello ")) resolve();
      }),
    ),
  );
  await gotoApp(page, origin);
  await hello;
}

test("closing the page stops the server", async ({ page }) => {
  await openApp(page);
  await page.close({ runBeforeUnload: true }); // as a user's close does
  await expect.poll(() => said, { timeout: 30_000 }).toContain("stopping: the last tab was closed");
  await expect.poll(() => server.exitCode).not.toBeNull();
});

test("a reload keeps the server", async ({ page }) => {
  await openApp(page);
  await page.reload();
  // Longer than the short grace: nothing to wait ON when the right answer is "nothing happens".
  await page.waitForTimeout(4_000);
  expect(server.exitCode).toBeNull();
  expect(said).not.toContain("stopping");
  await page.close({ runBeforeUnload: true }); // the reloaded page replaced the first: a quick stop again
  await expect.poll(() => said, { timeout: 30_000 }).toContain("stopping: the last tab was closed");
});

// A browser discarding a tab runs `pagehide` without asking `beforeunload`.
// Playwright's plain `close()` is that same sequence.
test("a page unloaded without being asked, as a discarded tab is, keeps the server", async ({ page }) => {
  await openApp(page);
  await page.close();
  // As above, nothing to wait ON; the page is gone, so not its own timer.
  await new Promise((resolve) => setTimeout(resolve, 4_000));
  expect(server.exitCode).toBeNull();
  expect(said).not.toContain("stopping");
});
