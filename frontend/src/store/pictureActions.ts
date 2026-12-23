// A true-colour picture's actions (plan item 58, S73): limits, scale bar, notes, the grey matrix and the figure export. LAZY: reached from
// the picture stage's toolbar through `import()`. Every edit writes the picture block of the dataset's metadata (lib/picture.ts), so each
// is ONE undo step of the dataset and is saved with it; the picture itself (`png`) is never rewritten.

import { postDownload, postJSON } from "../lib/api/http";
import { presetLabels } from "../lib/figurePresets";
import { FIGURE_STYLE_DPI } from "../lib/figureStyleDpi";
import { axisTitle, PICTURE_KEY, readPicture, scaleBarRefusal, xUnitOf, yUnitOf, withPictureView, type PictureBlock } from "../lib/picture";
import { pictureFigureBody } from "../lib/pictureExport";
import { DEFAULT_SCALE_BAR } from "../lib/mapScaleBarOptions";
import { nextDatasetId } from "./idSeq";
import { askParams } from "./paramDialog";
import { resolvePendingEdit } from "./pendingEdit";
import { asOneEditStep } from "./undoStep";
import { useApp } from "./useApp";
import type { Dataset, DataStruct } from "../lib/types";
import { EXTENSION } from "../lib/nameTail";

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
  const ux0 = xUnitOf(b);
  const uy0 = yUnitOf(b);
  const v = await askParams("Set X and Y", [
    { key: "x0", label: "X at the left edge", type: "number", default: b.x[0] },
    { key: "x1", label: "X at the right edge", type: "number", default: b.x[1] },
    { key: "y0", label: "Y at the bottom edge", type: "number", default: b.y[0] },
    { key: "y1", label: "Y at the top edge", type: "number", default: b.y[1] },
    { key: "ux", label: "Unit of X", type: "text", default: ux0, hint: "The scale bar takes its number and unit from X" },
    { key: "uy", label: "Unit of Y", type: "text", default: uy0, hint: "A scale bar needs the same unit as X" },
    { key: "xl", label: "X title", type: "text", default: b.xLabel ?? axisTitle(undefined, "X", ux0) },
    { key: "yl", label: "Y title", type: "text", default: b.yLabel ?? axisTitle(undefined, "Y", uy0) },
  ], { confirmLabel: "Set", message: `The picture is ${b.width} x ${b.height} px. The default limits are its pixel edges: 0 to ${b.width} across and 0 to ${b.height} up.` });
  if (!v) return;
  const x: [number, number] = [Number(v.x0), Number(v.x1)];
  const y: [number, number] = [Number(v.y0), Number(v.y1)];
  if (![...x, ...y].every(Number.isFinite)) return void refuse("Set X and Y: every limit must be a number");
  if (x[0] === x[1] || y[0] === y[1]) return void refuse("Set X and Y: the two limits of an axis must differ");
  const ux = String(v.ux).trim();
  const uy = String(v.uy).trim();
  // a title left as the automatic one for the old unit stays automatic: it follows the new unit
  const xl = String(v.xl).trim();
  const yl = String(v.yl).trim();
  const own = (t: string, axis: string, u0: string, u1: string): string | undefined => (t && t !== axisTitle(undefined, axis, u0) && t !== axisTitle(undefined, axis, u1) ? t : undefined);
  const next = withPictureView(b, { x, y, ...(ux !== "px" ? { xUnit: ux } : {}), ...(uy !== "px" ? { yUnit: uy } : {}), clear: ["xLabel", "yLabel", ...(ux === "px" ? (["xUnit"] as const) : []), ...(uy === "px" ? (["yUnit"] as const) : [])] });
  const xt = own(xl, "X", ux0, ux);
  const yt = own(yl, "Y", uy0, uy);
  writePicture(id, { ...next, ...(xt ? { xLabel: xt } : {}), ...(yt ? { yLabel: yt } : {}) }, "set picture X and Y");
}

/** Scale bar on or off (a round length near a fifth of the width, in the X unit, bottom right, white). */
export function toggleScaleBar(id: string): void {
  const p = pictureOf(id);
  if (!p) return;
  const why = p.block.scaleBar ? null : scaleBarRefusal(p.block);
  if (why) return void refuse(why);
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
  const stem = p.ds.name.replace(EXTENSION, "") || "picture";
  const fmt = ["png", "pdf", "svg"].includes(String(v.fmt)) ? String(v.fmt) : "png";
  try {
    await postDownload("/api/export/picture-figure", pictureFigureBody(p.block, { fmt, style: String(v.style), title: String(v.title).trim(), filename: `${stem}_picture` }), `${stem}_picture.${fmt}`);
    const left = p.block.scaleBar ? scaleBarRefusal(p.block) : null;
    get().setStatus(`exported “${p.ds.name}” as ${fmt.toUpperCase()}${left ? `; the scale bar is left out: X and Y have different units` : ""}`);
  } catch (e) {
    get().setStatus(`picture export refused: ${e instanceof Error ? e.message : String(e)}`, "danger");
  }
}

/** What the grey matrix cannot repeat of the old grey default, in words (empty: it is the same, to the bit). */
export function greyDifferences(b: PictureBlock): string[] {
  const out: string[] = [];
  if (b.shownWidth !== b.width || b.shownHeight !== b.height) out.push(`it is made from the stored ${b.shownWidth} x ${b.shownHeight} copy, not the ${b.width} x ${b.height} original`);
  if (b.notes.some((n) => n.includes("transparency flattened"))) out.push("transparent pixels were flattened onto white, where the old grey default ignored transparency");
  if (b.notes.some((n) => n.includes("stretched"))) out.push("a 16-bit or float grey was stretched to 8 bits");
  return out;
}

/** "Grey matrix": a new matrix of the picture's luminance, opened on the Map tab. The server makes it with the SAME luminance code a colour
 *  image opened as a grey map used (`io/image_picture.picture_grey_book`): identical values, labels, units and bottom-up rows for an
 *  8-bit RGB PNG; the picture's limits calibrate the axes (default limits: pixel numbers, as before). */
export async function greyMatrix(id: string): Promise<string | false> {
  const p = pictureOf(id);
  if (!p) return refuse("Grey matrix: this dataset is not a picture");
  let data: DataStruct;
  try {
    data = await postJSON<DataStruct>("/api/map-ops/picture-grey", { png: p.block.png, x: p.block.x, y: p.block.y });
  } catch (e) {
    return refuse(`Grey matrix refused: ${e instanceof Error ? e.message : String(e)}`);
  }
  const base = p.ds.name.replace(EXTENSION, "");
  const taken = new Set(get().datasets.map((d) => d.name));
  let name = `${base} (grey matrix)`;
  for (let i = 2; taken.has(name); i++) name = `${base} (grey matrix ${i})`;
  const sheet: Dataset = { id: nextDatasetId(), name, data };
  asOneEditStep(get, "picture to grey matrix", () => {
    get().addDataset(sheet);
    useApp.setState({ stageTab: "map" });
  });
  const diff = greyDifferences(p.block);
  get().setStatus(`“${name}”: ${data.values.length.toLocaleString()} cells${diff.length ? `; unlike the old grey default, ${diff.join("; ")}` : ", the same numbers the old grey default gave"}`);
  return sheet.id;
}
