// The request body of a picture's figure export (`POST /api/export/picture-figure`, routes/export_picture.py). Pure: the block in, the
// body out, so the picture, limits, scale bar and notes the canvas shows are exactly what the route renders. The route reads no path:
// the picture travels as the block's own base64 PNG, and the server checks its size from the PNG header before decoding a pixel.

import { axisTitle, scaleBarRefusal, xUnitOf, yUnitOf, type PictureBlock } from "./picture";

export interface PictureFigureBody {
  png: string;
  x: number[];
  y: number[];
  title: string;
  x_label: string;
  y_label: string;
  fmt: string;
  style: string;
  filename: string;
  scale_bar?: { length?: number; label?: string; unit: string; corner: string; color: string };
  labels?: { x: number; y: number; text: string }[];
}

export function pictureFigureBody(b: PictureBlock, o: { fmt: string; style: string; title: string; filename: string }): PictureFigureBody {
  return {
    png: b.png, x: [...b.x], y: [...b.y], title: o.title,
    x_label: axisTitle(b.xLabel, "X", xUnitOf(b)), y_label: axisTitle(b.yLabel, "Y", yUnitOf(b)),
    fmt: o.fmt, style: o.style, filename: o.filename,
    ...(b.scaleBar && !scaleBarRefusal(b) ? { scale_bar: { ...(b.scaleBar.length ? { length: b.scaleBar.length } : {}), ...(b.scaleBar.label ? { label: b.scaleBar.label } : {}), unit: xUnitOf(b), corner: b.scaleBar.corner, color: b.scaleBar.color } } : {}),
    ...(b.texts?.length ? { labels: b.texts.map((t) => ({ x: t.x, y: t.y, text: t.text })) } : {}),
  };
}
