// A true-colour picture on the canvas: the stored picture upright in its frame, the axes with the ticks the export sets, the scale bar and
// the notes. Pure over a canvas context (a recording stub in the tests). The figure export draws the same thing
// (`calc/figure_picture.py`); `tests/fixtures/wire/picture_view.json` pins the ticks, and the picture is painted with ONE plain
// `drawImage` of the stored copy (never a transform, never a colour map), so the screen shows the stored 8-bit colours.
import { axisTitle, pictureFrame, scaleBarRefusal, toPx, xUnitOf, yUnitOf, type PictureBlock, type Rect } from "../../lib/picture";
import { figureFont } from "../../lib/niceTicks";
import { niceTicks, tickText } from "../../lib/pictureTicks";
import { paintScaleBar } from "./mapScaleBarDraw";

export const PICTURE_FONT_PX = 12;
const FONT = figureFont(PICTURE_FONT_PX); // the Map stage's own face (lib/niceTicks.figureFont); the export uses the map export's rc

export interface PictureInk {
  ink: string;
  muted: string;
  bg: string;
}

/** Paint the whole stage `w` x `h` and return the frame the picture occupies (for hit tests). */
export function drawPicture(ctx: CanvasRenderingContext2D, image: CanvasImageSource, b: PictureBlock, w: number, h: number, ink: PictureInk): Rect {
  ctx.clearRect(0, 0, w, h);
  const f = pictureFrame(w, h, b.shownWidth, b.shownHeight);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, f.x, f.y, f.w, f.h); // the stored copy's top row is the frame's top: no flip
  ctx.strokeStyle = ink.muted;
  ctx.lineWidth = 1;
  ctx.strokeRect(f.x + 0.5, f.y + 0.5, f.w - 1, f.h - 1);
  ctx.font = FONT;
  ctx.fillStyle = ink.ink;
  ctx.strokeStyle = ink.ink;

  const xt = niceTicks(b.x[0], b.x[1]);
  const xs = tickText(xt);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  xt.forEach((v, i) => {
    const [px] = toPx(b, f, v, b.y[0]);
    ctx.beginPath();
    ctx.moveTo(px, f.y + f.h);
    ctx.lineTo(px, f.y + f.h + 4);
    ctx.stroke();
    ctx.fillText(xs[i]!, px, f.y + f.h + 6);
  });
  const yt = niceTicks(b.y[0], b.y[1]);
  const ys = tickText(yt);
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  yt.forEach((v, i) => {
    const [, py] = toPx(b, f, b.x[0], v);
    ctx.beginPath();
    ctx.moveTo(f.x - 4, py);
    ctx.lineTo(f.x, py);
    ctx.stroke();
    ctx.fillText(ys[i]!, f.x - 7, py);
  });

  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.fillText(axisTitle(b.xLabel, "X", xUnitOf(b)), f.x + f.w / 2, f.y + f.h + 42);
  ctx.save();
  ctx.translate(14, f.y + f.h / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textBaseline = "top";
  ctx.fillText(axisTitle(b.yLabel, "Y", yUnitOf(b)), 0, 0);
  ctx.restore();

  if (b.scaleBar && !scaleBarRefusal(b)) paintScaleBar(ctx, Math.abs(b.x[1] - b.x[0]), xUnitOf(b), f, b.scaleBar); // the bar's unit is the X axis's
  ctx.save();
  ctx.beginPath();
  ctx.rect(f.x, f.y, f.w, f.h);
  ctx.clip();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const n of b.texts ?? []) {
    const [px, py] = toPx(b, f, n.x, n.y);
    const tw = ctx.measureText(n.text)?.width ?? n.text.length * 7;
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillRect(px - tw / 2 - 4, py - PICTURE_FONT_PX / 2 - 3, tw + 8, PICTURE_FONT_PX + 6);
    ctx.strokeStyle = "#595959";
    ctx.strokeRect(px - tw / 2 - 4, py - PICTURE_FONT_PX / 2 - 3, tw + 8, PICTURE_FONT_PX + 6);
    ctx.fillStyle = "#111111";
    ctx.fillText(n.text, px, py);
  }
  ctx.restore();
  return f;
}
