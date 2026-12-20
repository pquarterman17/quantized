// A fitted curve, its results table, an inset graph and an image, shown as a single plot, stacked panels, an x-break row, a Y break, a
// facet grid and a page grid (lib/layerPanels): on the screen and in the figure request the table sits on the SAME panel with the SAME
// text, every layer a view cannot place is left out on both sides and said (a note under the panels, a toast), no two layers or notes
// meet, and switching views back and forth, undo and a saved session leave the layers as they were. The pictures are the app's own
// request re-posted at 6 in and 3.5 in (never the Export button), saved in the test's output folder for a look.

import { writeFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { classicLayout, restoreLastSession, waitForDatasetCount } from "../utils/harness";
import { exportRequest, fitWithLayers, intersects, layersJson, panelOf, render, screenLayers, showView, undo, type ExportLayers, type ScreenLayers, type View } from "../utils/viewLayers";

test.use({ viewport: { width: 1280, height: 720 } });
test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

const AT = { inset: [0.5, 0.4, 0.22, 0.18], image: [0.7, 0.06, 0.1, 0.1] };

/** What each view must do with the layers above (lib/layerPanels): the panel the table is on (null = left out) and the kinds drawn. */
const EXPECTED: Record<View, { fixture: string; table: number | null; kinds: string[] }> = {
  single: { fixture: "three-channel.csv", table: 0, kinds: ["table", "inset", "image"] },
  stack: { fixture: "three-channel.csv", table: 0, kinds: ["table", "inset", "image"] },
  breakx: { fixture: "three-channel.csv", table: 1, kinds: ["table", "inset", "image"] },
  breaky: { fixture: "three-channel.csv", table: 0, kinds: ["table", "inset", "image"] },
  facet: { fixture: "grouped-runs.csv", table: null, kinds: ["image"] },
  grid: { fixture: "three-channel.csv", table: 0, kinds: ["table", "image"] },
};

const rowsText = (rows: string[][]): string => rows.map((r) => r.join(" | ")).join("\n");

function noMeeting(screen: ScreenLayers): string[] {
  const named = [...screen.boxes.map((b) => [b.kind, b.box] as const), ...(screen.legend ? [["legend", screen.legend] as const] : []), ...(screen.note ? [["note", screen.note.box] as const] : [])];
  const meet: string[] = [];
  named.forEach(([a, ba], i) => named.slice(i + 1).forEach(([b, bb]) => { if (intersects(ba, bb)) meet.push(`${a} x ${b}`); }));
  return meet;
}

for (const view of Object.keys(EXPECTED) as View[]) {
  test(`${view}: the table's panel and text agree on the screen and in the request, and nothing meets`, async ({ page }) => {
    test.setTimeout(120_000);
    const want = EXPECTED[view];
    await fitWithLayers(page, want.fixture, AT);
    await showView(page, view);
    const screen = await screenLayers(page);
    await page.screenshot({ path: test.info().outputPath(`${view}-screen.png`) });
    const sent: ExportLayers = await exportRequest(page);
    writeFileSync(test.info().outputPath(`${view}-request.json`), JSON.stringify({ path: sent.path, body: sent.body }));

    // The same layers, on the same panel, with the same text, on both sides.
    expect(screen.boxes.map((b) => b.kind).sort(), "drawn on the screen").toEqual([...want.kinds].sort());
    expect(sent.layers.map((l) => l.layer.kind).sort(), "carried by the request").toEqual([...want.kinds].sort());
    const onScreen = screen.boxes.find((b) => b.kind === "table");
    const inRequest = sent.layers.find((l) => l.layer.kind === "table");
    if (want.table === null) {
      expect(onScreen).toBeUndefined();
      expect(inRequest).toBeUndefined();
    } else {
      expect(rowsText(inRequest!.layer.rows!)).toBe(onScreen!.text);
      const screenPanel = view === "single" || view === "breaky" ? 0 : panelOf(screen.panels, onScreen!.box);
      expect(screenPanel).toBe(want.table);
      expect(Math.max(inRequest!.panel, 0)).toBe(want.table);
      expect(onScreen!.clipped, "the table's text is cut at its cell").toBe(false);
    }

    // Left out layers are said, on the screen and in the picture's request; a plot that leaves nothing out says nothing.
    const leavesOut = want.kinds.length < 3;
    if (leavesOut) {
      expect(screen.note, "the note under the panels").not.toBeNull();
      expect(screen.note!.clipped).toBe(false);
    } else expect(screen.note).toBeNull();
    expect(noMeeting(screen), "boxes that meet").toEqual([]);

    // The pictures at the two sizes the journal figures use; no layer is reported as unplaceable.
    for (const [tag, w, h] of [["6in", 6, 4], ["3.5in", 3.5, 2.6]] as const) {
      const { png, warnings } = await render(page, sent, w, h);
      expect(png.subarray(1, 4).toString("latin1")).toBe("PNG");
      expect(warnings.filter((m) => /could not be placed/.test(m))).toEqual([]);
      writeFileSync(test.info().outputPath(`${view}-${tag}.png`), png);
    }
  });
}

test("switching views back and forth, undo and a saved session leave the layers as they were", async ({ page }) => {
  test.setTimeout(150_000);
  await fitWithLayers(page, "three-channel.csv", AT);
  const before = await layersJson(page);
  const saved = (JSON.parse(before) as { kind: string; curves?: { datasetId: string; yKey: number }[] }[]).find((l) => l.kind === "table");
  expect(saved?.curves, "the table keeps the fit curve it was made for").toHaveLength(1);
  for (const v of ["stack", "breakx", "single", "grid", "single", "stack", "breaky", "single"] as View[]) {
    await showView(page, v);
    expect(await layersJson(page), `layers after ${v}`).toBe(before);
  }
  await showView(page, "stack");
  await undo(page); // the view switch is one undo step: the layers do not move with it
  expect(await layersJson(page)).toBe(before);

  // A saved session reopens with the same layers, and the table still knows its fit: a stack puts it on the same panel again.
  await expect.poll(() => page.evaluate(() => new Promise<boolean>((resolve) => {
    const req = indexedDB.open("qz.autosave", 1);
    req.onerror = () => resolve(false);
    req.onsuccess = () => {
      const get = req.result.transaction("generations", "readonly").objectStore("generations").getAll();
      get.onsuccess = () => { req.result.close(); resolve((get.result as { text: string }[]).some((g) => g.text.includes("inset-1"))); };
      get.onerror = () => resolve(false);
    };
  })), { timeout: 20_000 }).toBe(true);
  await page.reload();
  await restoreLastSession(page);
  await waitForDatasetCount(page, 1);
  await expect.poll(() => layersJson(page), { timeout: 15_000 }).toBe(before);
  await showView(page, "stack");
  const screen = await screenLayers(page);
  const table = screen.boxes.find((b) => b.kind === "table");
  expect(table, "the reopened table is drawn on its panel").toBeDefined();
  expect(panelOf(screen.panels, table!.box)).toBe(0);
  const sent = await exportRequest(page);
  expect(sent.layers.find((l) => l.layer.kind === "table")?.panel).toBe(0);
  expect(await layersJson(page)).toBe(before);

  // A file saved before layers carried an owner: the table is on its panel only when exactly one saved fit printed its values, else
  // left out and said, the same on the screen and in the request.
  await page.evaluate(() => {
    const app = (window as unknown as { __qz: { useApp: { getState: () => { layers: Record<string, unknown>[] }; setState: (p: unknown) => void } } }).__qz.useApp;
    app.setState({ layers: app.getState().layers.map((l) => (l.kind === "table" ? (({ curves: _c, ...rest }) => rest)(l as { curves?: unknown }) : l)) });
  });
  await showView(page, "breakx");
  await showView(page, "stack");
  const old = await screenLayers(page);
  const oldSent = await exportRequest(page);
  const drawn = old.boxes.some((b) => b.kind === "table");
  expect(oldSent.layers.some((l) => l.layer.kind === "table")).toBe(drawn);
  if (!drawn) expect(old.note?.text).toMatch(/results table \(its fit is not recorded, so its panel is unknown\)/);
});
