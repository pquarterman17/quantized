// The installed app's file journey in a real browser against a real sidecar:
// native dialogs (answered by utils/fakeShell.ts), import by path, re-import,
// Save As then save in place, reopen from Recent, and a cancel that does
// nothing; then closing with unsaved changes. The things not real are the dialog
// window itself and the window's close button (the Rust side): the shell's
// close request is the DOM event it dispatches.

import { expect, test, type Page } from "@playwright/test";
import { appendFileSync, copyFileSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { startFakeShell, type FakeShell } from "../utils/fakeShell";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, restoreLastSession, waitForDatasetCount } from "../utils/harness";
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
  await runPaletteCommand(page, "Re-import from source");
  await expect.poll(async () => (await snapshot(page)).rows).toEqual([first.rows[0] + 1]);

  // Save As picks a file; nothing is downloaded.
  await runPaletteCommand(page, "Save as…");
  const save = await shell.nextDialog();
  expect(save.kind).toBe("save");
  shell.reply(save.id, [project]);
  await expect.poll(async () => (await snapshot(page)).project).toBe(project);
  expect(savedRows(project)).toEqual([first.rows[0] + 1]);

  // Save in place: the same file changes, with no dialog.
  appendFileSync(data, "101,9.5\n");
  await runPaletteCommand(page, "Re-import from source");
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
  await runPaletteCommand(page, "Save as…");
  shell.reply((await shell.nextDialog()).id, null);
  await (await savedAnswer).finished();
  await page.waitForTimeout(500); // nothing to wait ON: the assertion is that nothing follows
  expect(await snapshot(page)).toEqual(before);
  expect(browserFallbacks).toEqual([]);
});

/** What the shell does on its close button while the guard is armed; the request's number. */
const requestClose = (page: Page): Promise<number> => shell.requestClose(page);

/** The page's decisions, each with the number of the request it answers. */
const decisions = (): { close: boolean; seq: number }[] =>
  shell.notices.flatMap((n) => (n.op === "close_decision" ? [{ close: n.close, seq: n.seq }] : []));

/** Import `file` through the native Open dialog. */
async function importData(page: Page, file: string): Promise<void> {
  await runPaletteCommand(page, "Import data");
  shell.reply((await shell.nextDialog()).id, [file]);
  await waitForDatasetCount(page, 1);
}

test("closing with unsaved changes: Cancel, then Save", async ({ page }) => {
  test.setTimeout(90_000);
  const data = path.join(dir, "close.csv");
  const project = path.join(dir, "close.dwk");
  copyFileSync(fixturePath("dataset-a.csv"), data);
  await gotoApp(page, shell.origin);
  await expect.poll(() => shell.notices.at(-1)).toEqual({ op: "close_guard", armed: true });
  await importData(page, data);
  await runPaletteCommand(page, "Save as…");
  shell.reply((await shell.nextDialog()).id, [project]);
  await expect.poll(async () => (await snapshot(page)).project).toBe(project);
  const saved = savedRows(project);
  appendFileSync(data, "100,9.0\n");
  await runPaletteCommand(page, "Re-import from source");
  await expect.poll(async () => (await snapshot(page)).dirty).toBe(true);

  const before = decisions().length;
  const question = page.getByRole("alertdialog", { name: "Save changes to close.dwk?" });
  const first = await requestClose(page);
  await expect(question.getByRole("button", { name: "Save", exact: true })).toBeFocused();
  await expect.poll(() => shell.notices.at(-1)).toEqual({ op: "close_ack" });
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toBeHidden();
  await expect.poll(() => decisions().slice(before)).toEqual([{ close: false, seq: first }]);
  expect(savedRows(project)).toEqual(saved);

  const asked = shell.requests.length;
  const second = await requestClose(page);
  await question.getByRole("button", { name: "Save", exact: true }).click();
  await expect
    .poll(() => decisions().slice(before))
    .toEqual([
      { close: false, seq: first },
      { close: true, seq: second },
    ]);
  expect(savedRows(project)).toEqual([saved[0] + 1]);
  expect(shell.requests).toHaveLength(asked); // saved in place, no dialog
});

test("an unnamed project asks only once it changed since it was restored", async ({ page }) => {
  test.setTimeout(90_000);
  const data = path.join(dir, "unnamed.csv");
  copyFileSync(fixturePath("dataset-a.csv"), data);
  await gotoApp(page, shell.origin);
  await importData(page, data);
  const question = page.getByRole("alertdialog", { name: "Save changes to this project?" });

  // Changed, so it asks; Don't save closes and the autosave keeps the work.
  let before = decisions().length;
  let seq = await requestClose(page);
  await question.getByRole("button", { name: "Don't save" }).click();
  await expect.poll(() => decisions().slice(before)).toEqual([{ close: true, seq }]);

  await page.reload();
  await page.waitForFunction(() => Boolean((window as unknown as { __qz?: unknown }).__qz));
  await restoreLastSession(page);
  await waitForDatasetCount(page, 1);
  await page.waitForTimeout(1500); // nothing to wait ON: late hydration must not count as a change

  before = decisions().length;
  seq = await requestClose(page);
  await expect.poll(() => decisions().slice(before)).toEqual([{ close: true, seq }]);
  await expect(question).toBeHidden();
});
