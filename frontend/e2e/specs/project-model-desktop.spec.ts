// The project model in the installed app (utils/fakeShell.ts answers the native
// dialogs): the Save / Don't save / Cancel question comes before any dialog,
// Save writes the project's own file, a cancelled dialog loses nothing, and the
// window's close button still gets its own question.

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
  dir = realpathSync(mkdtempSync(path.join(tmpdir(), "qz-project-")));
  shell = await startFakeShell(path.join(dir, "config"));
});

test.afterAll(async () => {
  await shell?.stop();
  rmSync(dir, { recursive: true, force: true });
});

interface Snapshot {
  rows: number[];
  project: string | null;
  dirty: boolean;
}

const snapshot = (page: Page): Promise<Snapshot> =>
  page.evaluate(() => {
    type State = { datasets: { data: { time: number[] } }[]; currentProject: { path: string } | null; projectDirty: boolean };
    const s = (window as unknown as { __qz: { useApp: { getState: () => State } } }).__qz.useApp.getState();
    return { rows: s.datasets.map((d) => d.data.time.length), project: s.currentProject?.path ?? null, dirty: s.projectDirty };
  });

const savedRows = (file: string): number[] =>
  (JSON.parse(readFileSync(file, "utf8")) as { datasets: { data: { time: number[] } }[] }).datasets.map((d) => d.data.time.length);

const decisions = (): boolean[] => shell.notices.flatMap((n) => (n.op === "close_decision" ? [n.close] : []));

async function importData(page: Page, file: string): Promise<void> {
  await runPaletteCommand(page, "Import data");
  shell.reply((await shell.nextDialog()).id, [file]);
  await waitForDatasetCount(page, 1);
}

/** One more row in the data file, re-imported: an edit of the open project. */
async function edit(page: Page, data: string, row: string): Promise<void> {
  appendFileSync(data, row);
  await runPaletteCommand(page, "Re-import from source");
  await expect.poll(async () => (await snapshot(page)).dirty).toBe(true);
}

test("an unnamed project: a cancelled Save dialog keeps everything; a saved one closes", async ({ page }) => {
  test.setTimeout(90_000);
  const data = path.join(dir, "first.csv");
  const project = path.join(dir, "first.dwk");
  copyFileSync(fixturePath("dataset-a.csv"), data);
  await gotoApp(page, shell.origin);
  await importData(page, data);
  const before = await snapshot(page);
  const question = page.getByRole("alertdialog", { name: "Save changes to this project?" });

  // Save, then Cancel in the native dialog: the project stays as it was.
  await runPaletteCommand(page, "Close project");
  await expect(question.getByRole("button", { name: "Save", exact: true })).toBeFocused();
  const answered = page.waitForResponse((r) => r.url().endsWith("/api/desktop/save_file_dialog"));
  await question.getByRole("button", { name: "Save", exact: true }).click();
  shell.reply((await shell.nextDialog()).id, null);
  await (await answered).finished();
  await expect(question).toBeHidden();
  await page.waitForTimeout(500); // nothing to wait ON: the assertion is that nothing follows
  expect(await snapshot(page)).toEqual(before);

  // Save into a file: it is written first, and only then does the project close.
  await runPaletteCommand(page, "Close project");
  await question.getByRole("button", { name: "Save", exact: true }).click();
  shell.reply((await shell.nextDialog()).id, [project]);
  await waitForDatasetCount(page, 0);
  expect(savedRows(project)).toEqual(before.rows);
  expect((await snapshot(page)).project).toBeNull();

  // Undo brings it back under its own name, marked as changed.
  await page.keyboard.press("Control+z");
  await waitForDatasetCount(page, 1);
  await expect.poll(async () => await snapshot(page)).toEqual({ rows: before.rows, project, dirty: true });
});

test("a named project: the question comes before the Open dialog, Save writes its own file, and the window's close button asks for itself", async ({ page }) => {
  test.setTimeout(90_000);
  const data = path.join(dir, "second.csv");
  const project = path.join(dir, "second.dwk");
  copyFileSync(fixturePath("dataset-a.csv"), data);
  await gotoApp(page, shell.origin);
  await importData(page, data);
  await runPaletteCommand(page, "Save as…");
  shell.reply((await shell.nextDialog()).id, [project]);
  await expect.poll(async () => (await snapshot(page)).project).toBe(project);
  const saved = savedRows(project);

  // Nothing changed: Open… goes straight to the dialog. Cancelling it changes nothing.
  let opened = page.waitForResponse((r) => r.url().endsWith("/api/desktop/open_project_file"));
  await runPaletteCommand(page, "Open…");
  shell.reply((await shell.nextDialog()).id, null);
  await (await opened).finished();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  await edit(page, data, "100,9.0\n");
  const edited = await snapshot(page);
  const question = page.getByRole("alertdialog", { name: "Save changes to second.dwk?" });

  // Edited: the question first, and no dialog behind it. Escape keeps everything.
  const asked = shell.requests.length;
  await runPaletteCommand(page, "Open…");
  await expect(question.getByRole("button", { name: "Save", exact: true })).toBeFocused();
  expect(shell.requests).toHaveLength(asked);
  await page.keyboard.press("Escape");
  await expect(question).toBeHidden();
  expect(await snapshot(page)).toEqual(edited);
  expect(savedRows(project)).toEqual(saved);
  expect(shell.requests).toHaveLength(asked);

  // The window's close button while the question is up: one question, the close one, and Cancel keeps the window.
  await runPaletteCommand(page, "Close project");
  await expect(question).toBeVisible();
  const before = decisions().length;
  await page.evaluate(() => void window.dispatchEvent(new CustomEvent("qz:close-requested")));
  await expect.poll(() => shell.notices.at(-1)).toEqual({ op: "close_ack" });
  await expect(page.getByRole("alertdialog")).toHaveCount(1);
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect.poll(() => decisions().slice(before)).toEqual([false]);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(await snapshot(page)).toEqual(edited); // the project was not closed either

  // Save: written in place (no Save dialog), then the Open dialog; cancelling that leaves the saved project open.
  opened = page.waitForResponse((r) => r.url().endsWith("/api/desktop/open_project_file"));
  await runPaletteCommand(page, "Open…");
  await question.getByRole("button", { name: "Save", exact: true }).click();
  const dialog = await shell.nextDialog();
  expect(dialog.kind).toBe("open");
  expect(savedRows(project)).toEqual([saved[0] + 1]);
  shell.reply(dialog.id, null);
  await (await opened).finished();
  await expect.poll(async () => await snapshot(page)).toEqual({ ...edited, dirty: false });

  // Still this window's file: a further edit saves in place.
  await edit(page, data, "101,9.5\n");
  await page.keyboard.press("Control+s");
  await expect.poll(() => savedRows(project)).toEqual([saved[0] + 2]);
});

test("unsaved work: Ctrl+O and Ctrl+N ask before anything else, and Cancel keeps the data", async ({ page }) => {
  test.setTimeout(90_000);
  const data = path.join(dir, "third.csv");
  copyFileSync(fixturePath("dataset-a.csv"), data);
  await gotoApp(page, shell.origin);
  await importData(page, data);
  const before = await snapshot(page);
  const question = page.getByRole("alertdialog", { name: "Save changes to this project?" });
  const asked = shell.requests.length;

  for (const chord of ["Control+o", "Control+n"]) {
    await page.keyboard.press(chord);
    await expect(question.getByRole("button", { name: "Save", exact: true })).toBeFocused();
    await question.getByRole("button", { name: "Cancel" }).click();
    await expect(question).toHaveCount(0);
    expect(shell.requests).toHaveLength(asked); // no native dialog, before the question or after Cancel
    expect(await snapshot(page)).toEqual(before);
  }
});

test("a named project: Ctrl+O with a data file adds it to the project, Save writes the project, and the data file is never written @core", async ({ page }) => {
  test.setTimeout(90_000);
  const first = path.join(dir, "a.csv");
  const second = path.join(dir, "a2.csv");
  const data = path.join(dir, "b.csv");
  const project = path.join(dir, "p.dwk");
  copyFileSync(fixturePath("dataset-a.csv"), first);
  copyFileSync(fixturePath("dataset-a.csv"), second);
  copyFileSync(fixturePath("dataset-b.csv"), data);
  const bytes = readFileSync(data);
  await gotoApp(page, shell.origin);
  await importData(page, first);
  await runPaletteCommand(page, "Import data");
  shell.reply((await shell.nextDialog()).id, [second]);
  await waitForDatasetCount(page, 2);
  await runPaletteCommand(page, "Save as…");
  shell.reply((await shell.nextDialog()).id, [project]);
  await expect.poll(async () => await snapshot(page)).toMatchObject({ project, dirty: false });
  expect(savedRows(project)).toHaveLength(2);

  // Ctrl+O, a data file: no question (nothing is unsaved), and it joins the open project.
  await page.keyboard.press("Control+o");
  const open = await shell.nextDialog();
  expect(open.kind).toBe("open");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  shell.reply(open.id, [data]);
  await waitForDatasetCount(page, 3);
  await expect.poll(async () => await snapshot(page)).toMatchObject({ project, dirty: true });
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  // Ctrl+S writes the project's own file, with no native dialog.
  const asked = shell.requests.length;
  await page.keyboard.press("Control+s");
  await expect.poll(async () => (await snapshot(page)).dirty).toBe(false);
  expect(savedRows(project)).toHaveLength(3);
  expect(shell.requests).toHaveLength(asked);
  expect(readFileSync(data)).toEqual(bytes);

  // Save as… onto the data file is refused.
  await runPaletteCommand(page, "Save as…");
  const save = await shell.nextDialog();
  expect(save.kind).toBe("save");
  shell.reply(save.id, [data]);
  await expect(page.locator(".qzk-statusbar")).toContainText("save refused — b.csv is a file you imported from");
  expect((await snapshot(page)).project).toBe(project);
  expect(readFileSync(data)).toEqual(bytes);
});
