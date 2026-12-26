// Helpers for the "graph layers in every view" journeys: a fitted curve with its results table, an inset graph and an image on the
// plot, the plot put into each multi-panel view (stack, x-break row, Y break, facet grid, page grid), and what the screen draws and the
// figure request carries in each. Synthetic fixtures only (utils/fixtures.ts).

import { deflateSync } from "node:zlib";

import { expect, type Page } from "@playwright/test";

import { dropFileOnto } from "./dnd";
import { fixturePath } from "./fixtures";
import { gotoApp, waitForDatasetCount } from "./harness";
import { runPaletteCommand } from "./palette";
import { pickModel } from "./pickModel";
import { exportView, openFormatDialog } from "./exportView";

export type View = "single" | "stack" | "breakx" | "breaky" | "facet" | "grid";

type Store = {
  activeId: string;
  yFmt: object;
  layers: unknown[];
  stackMode: boolean;
  setStackMode: (on: boolean) => void;
  breakAtGaps: (id: string, ranges: number[][]) => void;
  setYFmt: (f: object) => void;
  facetByColumn: (id: string, col: number) => void;
  undo: () => void;
};
type Qz = { __qz: { useApp: { getState: () => Store; setState: (p: unknown) => void } } };

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buf) {
    let c = (crc ^ byte) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
/** A small valid PNG data URL (a red-to-blue ramp). */
export function rampPng(): string {
  const w = 24;
  const h = 24;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * (w * 3 + 1);
    raw[o + 1 + x * 3] = 200;
    raw[o + 2 + x * 3] = 60;
    raw[o + 3 + x * 3] = (x * 10) & 255;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
  return `data:image/png;base64,${png.toString("base64")}`;
}

/** Import `fixture`, fit a straight line to it, add the fit's results table to the graph, and add an inset graph and an image at `at`
 *  (fractions of the plot frame). The fit panel is left open on the page. */
export async function fitWithLayers(
  page: Page, fixture: string, at: { inset: number[]; image: number[] },
): Promise<void> {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(fixture));
  await waitForDatasetCount(page, 1);
  await page.locator("[data-ds-id]").first().click();
  await expect(page.locator(".qzk-stage .u-over").first()).toBeVisible();
  await runPaletteCommand(page, "Curve fit…");
  const panel = page.locator(".qzk-win").filter({ has: page.getByText("Curve fit", { exact: true }) });
  await pickModel(panel, "Linear");
  await expect(panel.getByRole("combobox", { name: "Model", exact: true })).toHaveAttribute("data-value", "Linear");
  await panel.getByRole("button", { name: "Fit", exact: true }).click();
  await expect(panel.getByRole("cell", { name: "reduced χ²", exact: true })).toBeVisible({ timeout: 15_000 });
  await panel.getByText("Results table on graph", { exact: true }).click();
  await panel.getByRole("button", { name: "Add results table to graph" }).click();
  await expect(page.locator("[data-layer-kind=table]")).toBeVisible();
  const src = rampPng();
  await page.evaluate(({ src, at }) => {
    const app = (window as unknown as Qz).__qz.useApp;
    const id = app.getState().activeId;
    const axis = { lim: null, scale: "linear", label: "", step: null };
    app.setState({
      layers: [
        ...app.getState().layers,
        { id: "inset-1", kind: "inset", at: at.inset, curves: [{ datasetId: id, xKey: null, yKey: 1, label: "" }], x: axis, y: axis, mark: "line" },
        { id: "image-1", kind: "image", at: at.image, src, name: "ramp" },
      ],
    });
  }, { src, at });
  await expect(page.locator("[data-layer-kind=inset]")).toBeVisible();
}

/** Put the plot into `view` through the store actions the product's own commands call. */
export async function showView(page: Page, view: View): Promise<void> {
  await page.evaluate((v) => {
    const app = (window as unknown as Qz).__qz.useApp;
    const s = app.getState();
    if (v === "single") s.setStackMode(false);
    else if (v === "stack") s.setStackMode(true);
    else if (v === "breakx") s.breakAtGaps(s.activeId, [[1.2, 2.2]]);
    else if (v === "breaky") s.setYFmt({ ...s.yFmt, breaks: [[2.6, 3.6]] });
    else if (v === "facet") s.facetByColumn(s.activeId, 1);
    else {
      const base = { datasetId: s.activeId, xKey: null, xLim: [0, 10], yLim: [0, 6], xLog: false, yLog: false };
      app.setState({ stackMode: true, composition: { kind: "spatial", panels: [{ ...base, yKeys: [0], row: 0, col: 0 }, { ...base, yKeys: [1], row: 1, col: 0 }] } });
    }
  }, view);
  // The multi-panel views are a lazy chunk: until it lands the old plot stands still, which the quiet wait below would accept.
  const plots = (): Promise<number> => // the view's own plot frames: an inset layer draws a plot too
    page.evaluate(() => [...document.querySelectorAll(".qzk-stage .u-over")].filter((e) => !e.closest("[data-testid=graph-layer]")).length);
  const wait = { timeout: 15_000, message: `the ${view} view's plot frames` };
  // (a Y break keeps whatever mode it was set in, so it has no count of its own)
  if (view === "single") await expect.poll(plots, wait).toBe(1);
  else if (view !== "breaky") await expect.poll(plots, wait).toBeGreaterThan(1);
  // The panels rebuild and the layers mount and place themselves frame by frame (slower under load): wait until what is drawn holds still.
  let last = "";
  let run = 0;
  for (let i = 0; i < 80 && run < 6; i++) {
    await page.waitForTimeout(150);
    const now = await page.evaluate(() => JSON.stringify([...document.querySelectorAll("[data-testid=graph-layer]")].map((e) => { const r = e.getBoundingClientRect(); return [(e as HTMLElement).dataset.layerKind, Math.round(r.left), Math.round(r.top), Math.round(r.width)]; }).concat([[document.querySelectorAll(".qzk-stage .u-over").length]] as never)));
    run = now === last ? run + 1 : 0;
    last = now;
  }
}

export interface Box { left: number; top: number; right: number; bottom: number }
export interface ScreenLayers {
  boxes: { id: string; kind: string; box: Box; text: string; clipped: boolean }[];
  panels: Box[];
  note: { text: string; box: Box; clipped: boolean } | null;
  legend: Box | null;
}

/** What the screen draws: each layer box (and its table text), the panels' plot frames, the note under the panels, the legend. */
export function screenLayers(page: Page): Promise<ScreenLayers> {
  return page.evaluate(() => {
    const box = (e: Element): Box => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
    const frames = [...document.querySelectorAll<HTMLElement>(".qzk-stage > div > div > .uplot .u-over, .qzk-stage > div > .uplot .u-over")];
    const note = document.querySelector<HTMLElement>("[data-testid=layers-not-drawn]");
    const legend = document.querySelector<HTMLElement>(".qzk-stage .qzk-legend");
    return {
      boxes: [...document.querySelectorAll<HTMLElement>("[data-testid=graph-layer]")].map((e) => ({
        id: e.dataset.layerKind ?? "",
        kind: e.dataset.layerKind ?? "",
        box: box(e),
        text: e.dataset.layerKind === "table" ? [...e.querySelectorAll("tr")].map((r) => [...r.querySelectorAll("td")].map((c) => c.textContent).join(" | ")).join("\n") : "",
        clipped: [...e.querySelectorAll<HTMLElement>("td")].some((c) => c.scrollWidth > c.clientWidth + 1),
      })),
      panels: frames.map(box),
      note: note ? { text: note.textContent ?? "", box: box(note), clipped: !!note.firstElementChild && note.firstElementChild.scrollHeight > note.firstElementChild.clientHeight + 1 } : null,
      legend: legend ? box(legend) : null,
    };
  });
}

export const intersects = (a: Box, b: Box): boolean => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;

/** Which of `panels` holds the centre of `box` (-1 when none). */
export function panelOf(panels: Box[], box: Box): number {
  // A table beside the plot (no clear place inside) stands right of every panel: it belongs to the panel at its height.
  const edge = Math.max(...panels.map((p) => p.right));
  const cx = box.left >= edge ? edge : (box.left + box.right) / 2;
  const cy = (box.top + box.bottom) / 2;
  return panels.findIndex((p) => cx >= p.left && cx <= p.right && cy >= p.top && cy <= p.bottom);
}

export interface WireLayer { kind: string; auto?: boolean; rows?: string[][]; panel?: number; at: number[] }
export interface ExportLayers { path: string; body: Record<string, unknown>; url: string; headers: Record<string, string>; layers: { panel: number; layer: WireLayer }[] }

/** The figure request the export of the view on show posts (the app's own request: nothing is clicked in a
 *  browser pane; the file's download is ignored), with each layer and the panel it rides. The plot toolbar's
 *  "Export as" menu opens the settings dialog; a multi-panel view has no plot toolbar, so there "Export figure…"
 *  opens either that dialog or the Export figure window. */
export async function exportRequest(page: Page): Promise<ExportLayers> {
  const arrow = page.getByRole("button", { name: "Export as", exact: true }).filter({ visible: true });
  if (await arrow.count()) await openFormatDialog(page);
  else await runPaletteCommand(page, "Export figure…");
  const dialog = page.getByRole("dialog", { name: "Export figure" });
  const view = exportView(page);
  await expect(dialog.or(view)).toBeVisible();
  let request;
  if (await view.isVisible()) {
    await view.getByRole("radio", { name: "PNG" }).click();
    const button = view.getByRole("button", { name: "Export PNG…", exact: true });
    await expect(button).toBeEnabled({ timeout: 30_000 });
    request = page.waitForRequest((r) => r.method() === "POST" && /\/api\/export\/figure(-page)?$/.test(new URL(r.url()).pathname));
    await button.click();
  } else {
    await dialog.getByLabel("Format").selectOption("png");
    request = page.waitForRequest((r) => r.method() === "POST" && /\/api\/export\/figure/.test(new URL(r.url()).pathname));
    await dialog.getByRole("button", { name: "Export", exact: true }).click();
  }
  const req = await request;
  const body = req.postDataJSON() as Record<string, unknown>;
  const headers = await req.allHeaders();
  delete headers["content-length"];
  const layers: { panel: number; layer: WireLayer }[] = [];
  const panels = body.panels as { figure: { overrides?: { layers?: WireLayer[] } } }[] | undefined;
  if (panels) panels.forEach((p, i) => (p.figure.overrides?.layers ?? []).forEach((layer) => layers.push({ panel: i, layer })));
  else ((body.overrides as { layers?: WireLayer[] } | undefined)?.layers ?? []).forEach((layer) => layers.push({ panel: layer.panel ?? -1, layer }));
  if (await view.isVisible()) await view.getByRole("button", { name: "Cancel", exact: true }).click();
  else await page.keyboard.press("Escape");
  return { path: new URL(req.url()).pathname, body, url: req.url(), headers, layers };
}

/** Re-post an export request at a real size and return the bytes and the warnings it carried (never the Export button). */
export async function render(page: Page, e: ExportLayers, width: number, height: number): Promise<{ png: Buffer; warnings: string[] }> {
  const res = await page.request.post(e.url, { headers: e.headers, data: { ...e.body, fmt: "png", dpi: 130, width_in: width, height_in: height } });
  expect(res.ok()).toBe(true);
  return { png: await res.body(), warnings: JSON.parse(res.headers()["x-figure-warnings"] ?? "[]") as string[] };
}

export const layersJson = (page: Page): Promise<string> => page.evaluate(() => JSON.stringify((window as unknown as Qz).__qz.useApp.getState().layers));
export const undo = (page: Page): Promise<void> => page.evaluate(() => (window as unknown as Qz).__qz.useApp.getState().undo());
