// The detector map: log colour with its scale, x = 2theta - 2 omega, y = sample
// angle, with the band and the two background windows over it. Edges drag; a
// click elsewhere picks that angle. The image is a canvas, everything written
// is SVG over it.

import { useEffect, useMemo, useRef, useState } from "react";

import { colormap, colormapCss } from "../../../lib/colormap";
import { observeResize, ownerWin } from "../../../lib/ownDocument";
import { useApp } from "../../../store/useApp";
import { sup } from "../../../lib/logTicks";
import { nearest, ticks, type MapFrames } from "./mapFrames";
import type { BandGeometry, Edge } from "./reflMapModel";

const M = { l: 46, r: 62, t: 8, b: 36 };
/** A decade written as the log axes write it: 1, 10, 10², 10⁻³. */
const decade = (v: number): string => {
  const k = Math.round(Math.log10(v));
  return k === 0 ? "1" : k === 1 ? "10" : `10${sup(k)}`;
};

/** Paint the map into a w x h canvas over [x0, x1] x [y0, y1]. */
function paint(canvas: HTMLCanvasElement, map: MapFrames, x0: number, x1: number, w: number, h: number): void {
  const dpr = ownerWin(canvas).devicePixelRatio || 1;
  const [W, H] = [Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr))];
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const img = ctx.createImageData(W, H);
  const lut = Array.from({ length: 256 }, (_, i) => colormap("viridis", i / 255));
  const omegas = map.frames.map((f) => f.omega);
  const [lmin, span] = [Math.log10(map.min), Math.log10(map.max) - Math.log10(map.min)];
  for (let py = 0; py < H; py++) {
    const f = map.frames[nearest(omegas, map.omegaHi - ((py + 0.5) / H) * (map.omegaHi - map.omegaLo))];
    const half = 0.5 * Math.abs(f.x[1] - f.x[0]);
    let j = 0;
    for (let px = 0; px < W; px++) {
      const x = x0 + ((px + 0.5) / W) * (x1 - x0);
      while (j < f.x.length - 1 && Math.abs(f.x[j + 1] - x) <= Math.abs(f.x[j] - x)) j++;
      if (Math.abs(f.x[j] - x) > 1.5 * half || !Number.isFinite(f.rate[j])) continue; // outside this strip
      const t = f.rate[j] > 0 ? (Math.log10(f.rate[j]) - lmin) / span : 0;
      const c = lut[Math.max(0, Math.min(255, Math.round(t * 255)))];
      const at = 4 * (py * W + px);
      img.data[at] = c[0];
      img.data[at + 1] = c[1];
      img.data[at + 2] = c[2];
      img.data[at + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

interface Props {
  map: MapFrames;
  /** Shown x range (deg of 2theta - 2 omega). */
  xRange: readonly [number, number];
  /** Band centre per sample angle. */
  centres: { omega: number; centre: number }[];
  geo: BandGeometry | null;
  picked: number | null;
  onPick: (omega: number) => void;
  onDrag: (edge: Edge, distance: number) => void;
  onDragging: (on: boolean) => void;
}

export default function MapView({ map, xRange, centres, geo, picked, onPick, onDrag, onDragging }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 480, h: 360 });
  const theme = useApp((s) => s.theme);
  const dragging = useRef<{ edge: Edge; omega: number } | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = (): void => {
      const h = Math.round(Math.min(520, Math.max(260, ownerWin(el).innerHeight * 0.48)));
      setSize((s) => (s.w === el.clientWidth && s.h === h ? s : { w: el.clientWidth || s.w, h }));
    };
    measure();
    return observeResize(el, measure);
  }, []);
  const [x0, x1] = xRange;
  const [w, h] = [Math.max(120, size.w - M.l - M.r), size.h - M.t - M.b];
  useEffect(() => {
    if (canvas.current) paint(canvas.current, map, x0, x1, w, h);
  }, [map, x0, x1, w, h, theme]);

  const X = (v: number): number => M.l + ((v - x0) / (x1 - x0)) * w;
  const Y = (v: number): number => M.t + ((map.omegaHi - v) / (map.omegaHi - map.omegaLo)) * h;
  const centreAt = useMemo(() => {
    const oms = centres.map((c) => c.omega);
    return (om: number): number => (centres.length ? centres[nearest(oms, om)].centre : 0);
  }, [centres]);
  const path = (offset: number): string => {
    const first = centres[0];
    const last = centres[centres.length - 1];
    const every = Math.max(1, Math.floor(centres.length / 100));
    const pts = [{ ...first, omega: map.omegaLo }, ...centres.filter((_, i) => i % every === 0), { ...last, omega: map.omegaHi }];
    return pts.map((p, i) => `${i ? "L" : "M"}${X(p.centre + offset).toFixed(1)},${Y(p.omega).toFixed(1)}`).join("");
  };
  const edges: { edge: Edge; at: number; label: string }[] = geo
    ? ([-1, 1] as const).flatMap((s) => [
        { edge: "half" as const, at: s * geo.half, label: "Band edge" },
        { edge: "gap" as const, at: s * (geo.half + geo.gap), label: "Window inner edge" },
        { edge: "win" as const, at: s * (geo.half + geo.gap + geo.win), label: "Window outer edge" },
      ])
    : [];

  const point = (e: React.PointerEvent): { x: number; omega: number; inside: boolean } => {
    const r = box.current!.getBoundingClientRect();
    const [px, py] = [e.clientX - r.left - M.l, e.clientY - r.top - M.t];
    return { x: x0 + (px / w) * (x1 - x0), omega: map.omegaHi - (py / h) * (map.omegaHi - map.omegaLo), inside: px >= 0 && px <= w && py >= 0 && py <= h };
  };
  const down = (e: React.PointerEvent): void => {
    if (e.button !== 0) return;
    const p = point(e);
    if (!p.inside) return;
    const px = (deg: number): number => (deg / (x1 - x0)) * w;
    // The nearest edge within 6 px. Where edges crowd, the nearest wins.
    let best: { edge: Edge; d: number } | null = null;
    for (const l of edges) {
      const d = Math.abs(px(p.x - centreAt(p.omega) - l.at));
      if (d <= 6 && (!best || d < best.d)) best = { edge: l.edge, d };
    }
    if (!best) return onPick(p.omega);
    dragging.current = { edge: best.edge, omega: p.omega };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
    onDragging(true);
  };
  const move = (e: React.PointerEvent): void => {
    const d = dragging.current;
    if (d) onDrag(d.edge, point(e).x - centreAt(d.omega));
  };
  const up = (): void => {
    if (!dragging.current) return;
    dragging.current = null;
    onDragging(false);
  };

  const barH = h - 4;
  const decades = ticks(Math.log10(map.min), Math.log10(map.max), 5).filter(Number.isInteger);
  const barY = (lg: number): number => M.t + 2 + barH * (1 - (lg - Math.log10(map.min)) / (Math.log10(map.max) - Math.log10(map.min)));
  return (
    <div ref={box} className="qzk-rm-map" style={{ height: size.h }} data-testid="refl-map-view"
      data-x0={x0} data-x1={x1} data-plot={`${M.l},${M.t},${w},${h}`} data-omega={`${map.omegaLo},${map.omegaHi}`}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <canvas ref={canvas} style={{ position: "absolute", left: M.l, top: M.t, width: w, height: h }} />
      <svg width={size.w} height={size.h} style={{ position: "absolute", inset: 0 }} role="img" aria-label="Detector map with the band and background windows">
        <defs>
          <clipPath id="qz-rm-clip"><rect x={M.l} y={M.t} width={w} height={h} /></clipPath>
          <linearGradient id="qz-rm-bar" x1="0" y1="1" x2="0" y2="0">
            {[0, 0.25, 0.5, 0.75, 1].map((t) => <stop key={t} offset={t} stopColor={colormapCss("viridis", t)} />)}
          </linearGradient>
        </defs>
        <rect className="qzk-rm-frame" x={M.l} y={M.t} width={w} height={h} />
        {geo && centres.length > 0 && (
          <g clipPath="url(#qz-rm-clip)">
            {edges.map((l, i) => (
              <g key={i} data-edge={l.edge}>
                <path className="qzk-rm-halo" d={path(l.at)} />
                <path className={l.edge === "half" ? "qzk-rm-band" : "qzk-rm-window"} d={path(l.at)} />
                <path className="qzk-rm-grab" d={path(l.at)}><title>{`${l.label}: drag to change`}</title></path>
              </g>
            ))}
          </g>
        )}
        {picked !== null && (
          <path className="qzk-rm-picked" d={`M${M.l - 5},${Y(picked)}h9M${M.l + w - 4},${Y(picked)}h9`} />
        )}
        {ticks(x0, x1, Math.max(w / 70, 5)).map((v) => (
          <g key={v}><line className="qzk-rm-tick" x1={X(v)} x2={X(v)} y1={M.t + h} y2={M.t + h + 4} /><text x={X(v)} y={M.t + h + 16} textAnchor="middle">{v}</text></g>
        ))}
        {ticks(map.omegaLo, map.omegaHi, h / 50).map((v) => (
          <g key={v}><line className="qzk-rm-tick" x1={M.l - 4} x2={M.l} y1={Y(v)} y2={Y(v)} /><text x={M.l - 7} y={Y(v) + 4} textAnchor="end">{v}</text></g>
        ))}
        <text className="qzk-rm-title" x={M.l + w / 2} y={size.h - 4} textAnchor="middle">2θ − 2ω (°)</text>
        <text className="qzk-rm-title" transform={`translate(11 ${M.t + h / 2}) rotate(-90)`} textAnchor="middle">Sample angle ω (°)</text>
        <rect x={M.l + w + 10} y={M.t + 2} width={9} height={barH} fill="url(#qz-rm-bar)" />
        {decades.map((lg) => <text key={lg} x={M.l + w + 23} y={Math.min(M.t + h - 2, Math.max(M.t + 9, barY(lg) + 4))}>{decade(10 ** lg)}</text>)}
        <text className="qzk-rm-title" x={M.l + w + 8} y={size.h - 4}>counts/s</text>
      </svg>
    </div>
  );
}
