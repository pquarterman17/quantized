// A true-colour picture's actions (plan item 58, S73): limits, scale bar, notes, the grey matrix and the figure export. LAZY: reached from
// the picture stage's toolbar through `import()`. Every edit writes the picture block of the dataset's metadata (lib/picture.ts), so each
// is ONE undo step of the dataset and is saved with it; the picture itself (`png`) is never rewritten.

import { postDownload } from "../lib/api/http";
import { presetLabels } from "../lib/figurePresets";
import { FIGURE_STYLE_DPI } from "../lib/figureStyleDpi";
import { gridDataStruct } from "../lib/matrixBuild";
import { PICTURE_KEY, pictureUnit, readPicture, withPictureView, type PictureBlock } from "../lib/picture";
import { greyGrid } from "../lib/pictureGrey";
import { pictureFigureBody } from "../lib/pictureExport";
import { DEFAULT_SCALE_BAR } from "../lib/mapScaleBarOptions";
import { nextDatasetId } from "./idSeq";
import { askParams } from "./paramDialog";
import { resolvePendingEdit } from "./pendingEdit";
import { asOneEditStep } from "./undoStep";
import { useApp } from "./useApp";
import type { Dataset } from "../lib/types";

const FIGURE_STYLES = Object.keys(FIGURE_STYLE_DPI);

const get = () => useApp.getState();

const pictureOf = (id: string): { ds: Dataset; block: PictureBlock } | null => {
  const ds = get().datasets.find((d) => d.id === id);
  const block = ds ? readPicture(ds.data.metadata) : null;
  return ds && block ? { ds, block } : null;
};

/** Write `block` into dataset `id` as one undo step. */
export function writePicture(id: string, block: PictureBlock, label: string): void {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds) return;
  if (resolvePendingEdit(get, ds, label, () => writePicture(id, block, label))) return;
  get().recordHistory(label);
  useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? { ...d, data: { ...d.data, metadata: { ...d.data.metadata, [PICTURE_KEY]: block } } } : d)) }));
}

const refuse = (text: string): false => {
  get().setStatus(text, "danger");
  return false;
};

/** "Set X and Y…": the value at each edge of the picture, and the axis titles. Reversed limits reverse the numbers, never the picture. */
export async function askLimits(id: string): Promise<void> {
  const p = pictureOf(id);
  if (!p) return;
  const b = p.block;
  const unit0 = pictureUnit(b);
  const v = await askParams("Set X and Y", [
    { key: "x0", label: "X at the left edge", type: "number", default: b.x[0] },
    { key: "x1", label: "X at the right edge", type: "number", default: b.x[1] },
    { key: "y0", label: "Y at the bottom edge", type: "number", default: b.y[0] },
    { key: "y1", label: "Y at the top edge", type: "number", default: b.y[1] },
    { key: "unit", label: "Unit of X and Y", type: "text", default: unit0, hint: "Shown in the axis titles and after the scale bar's number" },
    { key: "xl", label: "X title", type: "text", default: b.xLabel ?? `X (${unit0})` },
    { key: "yl", label: "Y title", type: "text", default: b.yLabel ?? `Y (${unit0})` },
  ], { confirmLabel: "Set", message: `The picture is ${b.width} x ${b.height} px. The default limits are its pixel edges: 0 to ${b.width} across and 0 to ${b.height} up.` });
  if (!v) return;
  const x: [number, number] = [Number(v.x0), Number(v.x1)];
  const y: [number, number] = [Number(v.y0), Number(v.y1)];
  if (![...x, ...y].every(Number.isFinite)) return void refuse("Set X and Y: every limit must be a number");
  if (x[0] === x[1] || y[0] === y[1]) return void refuse("Set X and Y: the two limits of an axis must differ");
  const unit = String(v.unit).trim() || "px";
  // a title left as the automatic one for the old unit stays automatic: it follows the new unit
  const xl = String(v.xl).trim();
  const yl = String(v.yl).trim();
  const own = (t: string, axis: string): string | undefined => (t && t !== `${axis} (${unit0})` && t !== `${axis} (${unit})` ? t : undefined);
  const next = withPictureView(b, { x, y, ...(unit !== "px" ? { unit } : {}), clear: ["xLabel", "yLabel", ...(unit === "px" ? (["unit"] as const) : [])] });
  const xt = own(xl, "X");
  const yt = own(yl, "Y");
  writePicture(id, { ...next, ...(xt ? { xLabel: xt } : {}), ...(yt ? { yLabel: yt } : {}) }, "set picture X and Y");
}

/** Scale bar on or off (a round length near a fifth of the width, in the X unit, bottom right, white). */
export function toggleScaleBar(id: string): void {
  const p = pictureOf(id);
  if (!p) return;
  writePicture(id, p.block.scaleBar ? withPictureView(p.block, { clear: ["scaleBar"] }) : withPictureView(p.block, { scaleBar: { ...DEFAULT_SCALE_BAR } }), p.block.scaleBar ? "hide picture scale bar" : "show picture scale bar");
}

/** "Add note…": a text at a position in data units (the middle of the picture to begin with). */
export async function askNote(id: string): Promise<void> {
  const p = pictureOf(id);
  if (!p) return;
  const b = p.block;
  const v = await askParams("Add a note", [
    { key: "text", label: "Text", type: "text", default: "" },
    { key: "x", label: "X", type: "number", default: Number(((b.x[0] + b.x[1]) / 2).toPrecision(6)) },
    { key: "y", label: "Y", type: "number", default: Number(((b.y[0] + b.y[1]) / 2).toPrecision(6)) },
  ], { confirmLabel: "Add", message: "A note sits at a point in the picture's X and Y units, in a box." });
  const text = v ? String(v.text).trim() : "";
  if (!v || !text) return;
  if ((b.texts?.length ?? 0) >= 200) return void refuse("a picture holds at most 200 notes");
  const x = Number(v.x);
  const y = Number(v.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return void refuse("Add a note: X and Y must be numbers");
  writePicture(id, withPictureView(b, { texts: [...(b.texts ?? []), { x, y, text: text.slice(0, 200) }] }), "add picture note");
}

export function clearNotes(id: string): void {
  const p = pictureOf(id);
  if (p?.block.texts?.length) writePicture(id, withPictureView(p.block, { clear: ["texts"] }), "clear picture notes");
}

/** "Export…": the figure through the server (PNG, PDF or SVG), the picture upright with the axes, scale bar and notes. */
export async function exportPicture(id: string): Promise<void> {
  const p = pictureOf(id);
  if (!p) return;
  const v = await askParams("Export picture", [
    { key: "fmt", label: "Format", type: "select", default: "png", options: ["png", "pdf", "svg"], hint: "PDF and SVG keep the axes as vectors; the picture is its stored pixels in all three" },
    { key: "style", label: "Style", type: "select", default: "default", options: FIGURE_STYLES, optionLabels: presetLabels(FIGURE_STYLES) },
    { key: "title", label: "Title", type: "text", default: "" },
  ], { confirmLabel: "Export" });
  if (!v) return;
  const stem = p.ds.name.replace(/\.[^.]+$/, "") || "picture";
  const fmt = ["png", "pdf", "svg"].includes(String(v.fmt)) ? String(v.fmt) : "png";
  try {
    await postDownload("/api/export/picture-figure", pictureFigureBody(p.block, { fmt, style: String(v.style), title: String(v.title).trim(), filename: `${stem}_picture` }), `${stem}_picture.${fmt}`);
    get().setStatus(`exported “${p.ds.name}” as ${fmt.toUpperCase()}`);
  } catch (e) {
    get().setStatus(`picture export refused: ${e instanceof Error ? e.message : String(e)}`, "danger");
  }
}

/** The stored copy's pixels (RGBA) through the browser's own decoder. */
async function pixelsOf(b: PictureBlock): Promise<{ data: Uint8ClampedArray; width: number; height: number }> {
  const bytes = Uint8Array.from(atob(b.png), (c) => c.charCodeAt(0));
  const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
  const canvas = document.createElement("canvas");
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas to read the pixels with");
  ctx.drawImage(bmp, 0, 0);
  const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
  return { data: img.data, width: bmp.width, height: bmp.height };
}

/** "Grey matrix": a new matrix of the picture's luminance (lib/pictureGrey.ts), opened on the Map tab. */
export async function greyMatrix(id: string): Promise<string | false> {
  const p = pictureOf(id);
  if (!p) return refuse("Grey matrix: this dataset is not a picture");
  let px: Awaited<ReturnType<typeof pixelsOf>>;
  try {
    px = await pixelsOf(p.block);
  } catch (e) {
    return refuse(`Grey matrix: the picture could not be read (${e instanceof Error ? e.message : String(e)})`);
  }
  if (px.width !== p.block.shownWidth || px.height !== p.block.shownHeight) return refuse("Grey matrix: the stored picture does not have the size its record says");
  const grid = greyGrid(px.data, px.width, px.height, p.block);
  const data = gridDataStruct(grid, { x: "X", y: "Y", z: "Luminance" }, {
    image_conversion: "luminance 0.299 R + 0.587 G + 0.114 B (ITU-R BT.601) of the stored picture",
    source_picture: p.ds.name,
  });
  const taken = new Set(get().datasets.map((d) => d.name));
  let name = `${p.ds.name.replace(/\.[^.]+$/, "")} (grey matrix)`;
  for (let i = 2; taken.has(name); i++) name = `${p.ds.name.replace(/\.[^.]+$/, "")} (grey matrix ${i})`;
  const sheet: Dataset = { id: nextDatasetId(), name, data };
  asOneEditStep(get, "picture to grey matrix", () => get().addDataset(sheet));
  const reduced = p.block.shownWidth !== p.block.width || p.block.shownHeight !== p.block.height;
  get().setStatus(`“${name}”: ${px.width} x ${px.height} grey matrix${reduced ? ` from the stored copy (the picture is ${p.block.width} x ${p.block.height} px)` : ""}`);
  return sheet.id;
}
