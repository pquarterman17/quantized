// Model pane: the drawn layer stack. Ambient on top, substrate at the bottom,
// films between them with a height that follows the thickness. Click selects
// the layer (and its table row); drag an interior layer to reorder it; Alt plus
// Up or Down does the same from the keyboard, Up or Down alone moves between
// layers. The ambient and the substrate never move.

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import type { WsLayer } from "./reflWsTypes";

const W = 260;
const GAP = 2;
const END_H = 18;
const MIN_H = 16;
/** Height budget of the whole picture (about six layers); more layers grow it. */
const CAP = 132;
const SERIES = 8;
const CHAR_W = 6.6; // generous width of one 11 px label character

/** Drawn heights: ambient and substrate fixed, films share what is left of the
 *  cap roughly by thickness (compressed), never below the minimum block. */
export function layerHeights(layers: WsLayer[]): number[] {
  const n = layers.length;
  const films = layers.slice(1, n - 1);
  const avail = CAP - 2 * END_H - GAP * (n - 1);
  const w = films.map((l) => Math.pow(Math.max(1, l.thickness.value), 0.6));
  const sum = w.reduce((a, b) => a + b, 0) || 1;
  const h = w.map((x) => Math.max(MIN_H, Math.round((avail * x) / sum)));
  const excess = h.reduce((a, b) => a + b, 0) - avail;
  if (excess > 0) {
    const room = h.reduce((a, b) => a + (b - MIN_H), 0);
    if (room > 0) for (let i = 0; i < h.length; i++) h[i] -= Math.floor(((h[i] - MIN_H) * Math.min(excess, room)) / room);
  }
  return [END_H, ...h, END_H];
}

function tops(layers: WsLayer[]): { y: number[]; h: number[]; total: number } {
  const y: number[] = [];
  const h = layerHeights(layers);
  let at = 0;
  h.forEach((hh) => {
    y.push(at);
    at += hh + GAP;
  });
  return { y, h, total: at - GAP };
}

/** The index a dragged film lands on when its centre sits at `centre`. */
export function dropIndex(layers: WsLayer[], from: number, centre: number): number {
  const { y, h } = tops(layers);
  let before = 0;
  for (let i = 1; i < layers.length - 1; i++) {
    if (i !== from && y[i] + h[i] / 2 < centre) before++;
  }
  return 1 + before;
}

/** The name cut to the room left beside the thickness text. */
function shortName(name: string, room: number): string {
  const max = Math.max(3, Math.floor(room / CHAR_W));
  return name.length > max ? `${name.slice(0, max - 1)}…` : name;
}

export default function StackPicture({
  layers,
  selectedId,
  onSelect,
  onMove,
}: {
  layers: WsLayer[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onMove: (id: string, toIndex: number) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const refocus = useRef<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; startY: number; dy: number; scale: number } | null>(null);
  const { y, h, total } = tops(layers);
  const order = layers.map((l) => l.id).join("|");

  // A reordered node is moved in the DOM, which drops its focus: put it back.
  useEffect(() => {
    const id = refocus.current;
    if (!id) return;
    refocus.current = null;
    svg.current?.querySelector<SVGGElement>(`[data-layer-id="${id}"]`)?.focus();
  }, [order]);

  const focusAt = (i: number) =>
    svg.current?.querySelector<SVGGElement>(`[data-layer-id="${layers[i]?.id}"]`)?.focus();

  const onKey = (e: KeyboardEvent<SVGGElement>, i: number) => {
    const layer = layers[i];
    const dir = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (dir && e.altKey) {
      e.preventDefault();
      if (i > 0 && i < layers.length - 1) {
        refocus.current = layer.id;
        onMove(layer.id, i + dir);
      }
    } else if (dir) {
      e.preventDefault();
      const to = Math.max(0, Math.min(layers.length - 1, i + dir));
      onSelect(layers[to].id);
      focusAt(to);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(layer.id);
    }
  };

  const down = (e: PointerEvent<SVGGElement>, i: number) => {
    onSelect(layers[i].id);
    if (i === 0 || i === layers.length - 1) return;
    const box = svg.current?.getBoundingClientRect();
    const scale = box && box.height > 0 ? box.height / total : 1;
    svg.current?.setPointerCapture?.(e.pointerId);
    setDrag({ id: layers[i].id, startY: e.clientY, dy: 0, scale });
  };
  const move = (e: PointerEvent<SVGSVGElement>) => {
    if (drag) setDrag({ ...drag, dy: (e.clientY - drag.startY) / drag.scale });
  };
  const from = drag ? layers.findIndex((l) => l.id === drag.id) : -1;
  const to = drag && from > 0 ? dropIndex(layers, from, y[from] + h[from] / 2 + drag.dy) : -1;
  const up = () => {
    if (drag && from > 0 && to !== from && Math.abs(drag.dy) > 2) onMove(drag.id, to);
    setDrag(null);
  };

  // The line that shows where a dragged film would land.
  const slot = to < 0 || to === from ? null : to < from ? y[to] - GAP / 2 : y[to] + h[to] + GAP / 2;

  return (
    <svg
      ref={svg}
      className="qzk-ws-stack"
      viewBox={`0 0 ${W} ${total}`}
      width="100%"
      role="group"
      aria-label="Layer stack"
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => setDrag(null)}
    >
      {layers.map((layer, i) => {
        const end = i === 0 || i === layers.length - 1;
        const dragging = drag?.id === layer.id;
        const t = end ? "" : `${Number(layer.thickness.value.toPrecision(4))} Å`;
        return (
          <g
            key={layer.id}
            data-layer-id={layer.id}
            role="button"
            tabIndex={0}
            aria-pressed={layer.id === selectedId}
            aria-label={`${layer.name}${t ? `, ${t}` : ""}, ${i + 1} of ${layers.length}${end ? ", fixed" : ", Alt plus arrow moves it"}`}
            className={`qzk-ws-stack-layer${end ? " qzk-ws-fixed" : ""}${layer.id === selectedId ? " qzk-ws-sel" : ""}${dragging ? " qzk-ws-drag" : ""}`}
            transform={dragging ? `translate(0 ${drag.dy})` : undefined}
            onPointerDown={(e) => down(e, i)}
            onKeyDown={(e) => onKey(e, i)}
          >
            <title>{layer.name}</title>
            <rect
              x={0}
              y={y[i]}
              width={W}
              height={h[i]}
              rx={3}
              style={end ? undefined : { fill: `color-mix(in oklab, var(--series-${(i % SERIES) + 1}) 30%, var(--surface-1))` }}
            />
            <text x={8} y={y[i] + h[i] / 2} dominantBaseline="central">
              {shortName(layer.name, W - 24 - (t ? t.length * CHAR_W : 0))}
            </text>
            {t && (
              <text x={W - 8} y={y[i] + h[i] / 2} dominantBaseline="central" textAnchor="end" className="qzk-ws-stack-t">
                {t}
              </text>
            )}
          </g>
        );
      })}
      {slot !== null && <line className="qzk-ws-drop" x1={0} x2={W} y1={slot} y2={slot} />}
    </svg>
  );
}
