// The installed app's file journey in a real browser against a real sidecar:
// native dialogs (answered by utils/fakeShell.ts), import by path, re-import,
// Save As then save in place, reopen from Recent, and a cancel that does
// nothing. The one thing not real is the dialog window itself (the Rust side).

import { expect, test, type Page } from "@playwright/test";
import { appendFileSync, copyFileSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { startFakeShell, type FakeShell } from "../utils/fakeShell";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

let dir = "";
let shell: FakeShell;

test.beforeAll(async () => {
  test.setTimeout(120_000); // a cold server import
  dir = realpathSync(mkdtempSync(path.join(tmpdir(), "qz-shell-")));
  shell = await startFakeShell(path.join(dir, "config"));
});

test.afterAll(async () => {
  await shell?.stop();
  rmSync(dir, { recursive: true, force: true });
});

interface Snapshot {
  rows: number[];
  sources: (string | undefined)[];
  project: string | null;
  dirty: boolean;
}

const snapshot = (page: Page): Promise<Snapshot> =>
  page.evaluate(() => {
    type State = {
      datasets: { data: { time: number[] }; source?: { path: string } }[];
      currentProject: { path: string } | null;
      projectDirty: boolean;
    };
    const s = (window as unknown as { __qz: { useApp: { getState: () => State } } }).__qz.useApp.getState();
    return {
      rows: s.datasets.map((d) => d.data.time.length),
      sources: s.datasets.map((d) => d.source?.path),
      project: s.currentProject?.path ?? null,
      dirty: s.projectDirty,
    };
  });

/** Dataset rows as written to the project file. */
function savedRows(file: string): number[] {
  const ws = JSON.parse(readFileSync(file, "utf8")) as { datasets: { data: { time: number[] } }[] };
  return ws.datasets.map((d) => d.data.time.length);
}

test("native dialogs, real paths, save in place and reopen", async ({ page }) => {
  test.setTimeout(90_000);
  const data = path.join(dir, "donn\u00e9es run.csv");
  const project = path.join(dir, "my project.dwk");
  copyFileSync(fixturePath("dataset-a.csv"), data);
  const browserFallbacks: string[] = [];
  page.on("filechooser", () => browserFallbacks.push("file picker"));
  page.on("download", () => browserFallbacks.push("download"));

  await gotoApp(page, shell.origin);
  expect(await page.evaluate(() => document.cookie)).toContain(`qz_shell_${new URL(shell.origin).port}=tauri`);

  // Open a data file through the native dialog.
  await runPaletteCommand(page, "Import data");
  const open = await shell.nextDialog();
  expect(open).toMatchObject({ kind: "open", multiple: true });
  shell.reply(open.id, [data]);
  await waitForDatasetCount(page, 1);
  const first = await snapshot(page);
  expect(first.sources).toEqual([data]);

  // Re-import after the file changed on disk: no dialog.
  appendFileSync(data, "100,9.0\n");
  await runPaletteCommand(page, "Re-import active dataset");
  await expect.poll(async () => (await snapshot(page)).rows).toEqual([first.rows[0] + 1]);

  // Save As picks a file; nothing is downloaded.
  await runPaletteCommand(page, "Save workspace as");
  const save = await shell.nextDialog();
  expect(save.kind).toBe("save");
  shell.reply(save.id, [project]);
  await expect.poll(async () => (await snapshot(page)).project).toBe(project);
  expect(savedRows(project)).toEqual([first.rows[0] + 1]);

  // Save in place: the same file changes, with no dialog.
  appendFileSync(data, "101,9.5\n");
  await runPaletteCommand(page, "Re-import active dataset");
  await expect.poll(async () => (await snapshot(page)).dirty).toBe(true);
  const asked = shell.requests.length;
  await page.keyboard.press("Control+s");
  await expect.poll(() => savedRows(project)).toEqual([first.rows[0] + 2]);
  await expect.poll(async () => (await snapshot(page)).dirty).toBe(false);
  expect(shell.requests).toHaveLength(asked);

  // Reopen from Recent after a reload: no dialog, and still writable.
  await page.reload();
  await page.waitForFunction(() => Boolean((window as unknown as { __qz?: unknown }).__qz));
  expect((await snapshot(page)).rows).toEqual([]);
  await runPaletteCommand(page, "Open recent project: my project.dwk");
  await expect.poll(async () => (await snapshot(page)).rows).toEqual([first.rows[0] + 2]);
  expect((await snapshot(page)).project).toBe(project);
  expect(shell.requests).toHaveLength(asked);

  // A cancelled dialog does nothing, and no browser picker takes its place.
  const before = await snapshot(page);
  const answered = page.waitForResponse((r) => r.url().endsWith("/api/desktop/pick_files"));
  await runPaletteCommand(page, "Import data");
  const cancelled = await shell.nextDialog();
  shell.reply(cancelled.id, null);
  await (await answered).finished();
  const savedAnswer = page.waitForResponse((r) => r.url().endsWith("/api/desktop/save_file_dialog"));
  await runPaletteCommand(page, "Save workspace as");
  shell.reply((await shell.nextDialog()).id, null);
  await (await savedAnswer).finished();
  await page.waitForTimeout(500); // nothing to wait ON: the assertion is that nothing follows
  expect(await snapshot(page)).toEqual(before);
  expect(browserFallbacks).toEqual([]);
});
