// A true-colour picture on the Map tab (plan item 58, S73): laid over the map stage when the dataset holds a picture
// (`metadata.picture`, lib/picture.ts). The picture is painted as its stored 8-bit colours, upright, in a frame with its own pixel
// aspect; the toolbar sets the X and Y limits, the scale bar and the notes, turns the picture into a grey matrix, and exports the figure.
// The map beneath is a 2 x 2 placeholder; the colour-map controls of the grid map do not apply to a colour picture and are not shown.
import { useEffect, useMemo, useRef, useState } from "react";

import { readPicture, scaleBarRefusal } from "../../lib/picture";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { useApp } from "../../store/useApp";
import { drawPicture, type PictureInk } from "./pictureDraw";

const actions = () => runLazy("Loading picture tools…", () => import("../../store/pictureActions"));

function cssVar(name: string, fallback: string): string {
  if (typeof getComputedStyle !== "function") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

export default function PictureStage({ datasetId }: { datasetId: string }) {
  const ds = useApp((s) => s.datasets.find((d) => d.id === datasetId));
  const theme = useApp((s) => s.theme);
  const block = useMemo(() => readPicture(ds?.data.metadata), [ds?.data.metadata]);
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const png = block?.png;

  useEffect(() => {
    if (!png) return;
    let live = true;
    const img = new Image();
    img.onload = () => { if (live) setImage(img); };
    img.onerror = () => { if (live) setImage(null); };
    img.src = `data:image/png;base64,${png}`;
    return () => { live = false; };
  }, [png]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const measure = () => setSize({ w: host.clientWidth, h: host.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(host);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !block || !image || size.w < 2 || size.h < 2) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const ink: PictureInk = { ink: cssVar("--text", "#e6e6e6"), muted: cssVar("--text-dim", "#9aa"), bg: cssVar("--bg", "#111") };
    drawPicture(ctx, image, block, size.w, size.h, ink);
  }, [block, image, size, theme]);

  if (!ds || !block) return null;
  const run = (f: (m: typeof import("../../store/pictureActions")) => unknown) => void actions().then((m) => void f(m), onLoadFailure);
  const noBar = scaleBarRefusal(block);
  const reduced = block.shownWidth !== block.width || block.shownHeight !== block.height;
  return (
    <div className="qzk-stage" data-picture-stage="" style={{ position: "absolute", inset: 0, zIndex: 5, background: "var(--bg, #111)" }}>
      <div className="qzk-glass qzk-ds-meta" role="toolbar" aria-label="Picture" style={{ position: "absolute", left: 8, right: 8, top: 4, zIndex: 1, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", padding: "2px 6px" }}>
        <span title={block.notes.join("; ")}>
          {block.width} × {block.height} px, true colour{reduced ? `, stored at ${block.shownWidth} × ${block.shownHeight}` : ""}
        </span>
        <button type="button" className="qz-btn qz-ghost qz-sm" title="The value at each edge of the picture, and the axis titles" onClick={() => run((m) => m.askLimits(datasetId))}>Set X and Y…</button>
        <button type="button" className="qz-btn qz-ghost qz-sm" aria-pressed={block.scaleBar !== undefined} aria-disabled={noBar && !block.scaleBar ? true : undefined} title={noBar ?? "A scale bar in the X unit"} onClick={() => run((m) => m.toggleScaleBar(datasetId))}>Scale bar</button>
        {block.scaleBar && noBar ? <span role="status" style={{ color: "var(--danger, #c0392b)" }}>{noBar}</span> : null}
        <button type="button" className="qz-btn qz-ghost qz-sm" title="A text at a point of the picture" onClick={() => run((m) => m.askNote(datasetId))}>Add note…</button>
        {block.texts?.length ? <button type="button" className="qz-btn qz-ghost qz-sm" title={`Remove the ${block.texts.length} note(s)`} onClick={() => run((m) => m.clearNotes(datasetId))}>Clear notes</button> : null}
        <button type="button" className="qz-btn qz-ghost qz-sm" title="A new matrix of the picture's luminance" onClick={() => run((m) => m.greyMatrix(datasetId))}>Grey matrix</button>
        <button type="button" className="qz-btn qz-ghost qz-sm" title="The figure as PNG, PDF or SVG" onClick={() => run((m) => m.exportPicture(datasetId))}>Export…</button>
      </div>
      <div ref={hostRef} style={{ position: "absolute", inset: 0, top: 30 }}>
        <canvas ref={canvasRef} role="img" aria-label={`Picture ${ds.name}`} style={{ width: "100%", height: "100%", display: "block" }} />
      </div>
    </div>
  );
}
