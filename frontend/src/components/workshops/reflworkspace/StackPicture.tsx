// Model pane: the drawn layer stack, a slim strip beside the layer table. Ambient on top (a dashed outline), substrate
// at the bottom (a plain block), films between them with a height that follows the thickness and a colour of their
// own (the swatch by the layer's name in the table is the same colour). No text in the drawing: a tooltip and the
// accessible name carry the name and thickness. Click selects the layer (and its table row); drag an interior layer to
// reorder it; Alt plus Up or Down does the same from the keyboard, Up or Down alone moves between layers. The ambient
// and the substrate never move.

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

import { dropIndex, groupStripes, layerColorVar, layerKind, layerTops, STACK_GAP, STACK_W, type DrawGroup } from "./layerLook";
import type { WsLayer } from "./reflWsTypes";

const NO_GROUPS: readonly DrawGroup[] = [];

export default function StackPicture({
  layers,
  selectedId,
  selectedIds,
  onSelect,
  onMove,
  height,
  label = "Layer stack",
  groups = NO_GROUPS,
}: {
  layers: WsLayer[];
  selectedId: string | null;
  /** Every selected layer (a run of rows); defaults to `selectedId` alone. */
  selectedIds?: ReadonlySet<string>;
  onSelect: (id: string) => void;
  onMove: (id: string, toIndex: number) => void;
  /** The drawing's height in px: the height of the table's layer rows. */
  height: number;
  label?: string;
  /** Repeat groups: each is drawn as a few periods in proportion, not every repeat. */
  groups?: readonly DrawGroup[];
}) {
  const isSel = (id: string): boolean => (selectedIds ? selectedIds.has(id) : id === selectedId);
  const svg = useRef<SVGSVGElement>(null);
  const refocus = useRef<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; startY: number; dy: number; scale: number } | null>(null);
  const { y, h } = layerTops(layers, height, groups);
  const stripes = new Map<number, { y: number; h: number }[]>();
  for (const g of groups) groupStripes(layers, y, h, g).forEach((rows, m) => stripes.set(g.first + m, rows));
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
    const scale = box && box.height > 0 ? box.height / height : 1;
    svg.current?.setPointerCapture?.(e.pointerId);
    setDrag({ id: layers[i].id, startY: e.clientY, dy: 0, scale });
  };
  const move = (e: PointerEvent<SVGSVGElement>) => {
    if (drag) setDrag({ ...drag, dy: (e.clientY - drag.startY) / drag.scale });
  };
  const from = drag ? layers.findIndex((l) => l.id === drag.id) : -1;
  const to = drag && from > 0 ? dropIndex(layers, from, y[from] + h[from] / 2 + drag.dy, height, groups) : -1;
  const up = () => {
    if (drag && from > 0 && to !== from && Math.abs(drag.dy) > 2) onMove(drag.id, to);
    setDrag(null);
  };

  // The line that shows where a dragged film would land.
  const slot = to < 0 || to === from ? null : to < from ? y[to] - STACK_GAP / 2 : y[to] + h[to] + STACK_GAP / 2;

  return (
    <svg
      ref={svg}
      className="qzk-ws-stack"
      viewBox={`0 0 ${STACK_W} ${height}`}
      width={STACK_W}
      height={height}
      role="group"
      aria-label={label}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => setDrag(null)}
    >
      {layers.map((layer, i) => {
        const kind = layerKind(i, layers.length);
        const end = kind !== "film";
        const dragging = drag?.id === layer.id;
        const t = end ? "" : `${Number(layer.thickness.value.toPrecision(4))} Å`;
        const color = layerColorVar(layer, i, layers.length);
        return (
          <g
            key={layer.id}
            data-layer-id={layer.id}
            role="button"
            tabIndex={0}
            aria-pressed={isSel(layer.id)}
            aria-label={`${layer.name}${t ? `, ${t}` : ""}, ${i + 1} of ${layers.length}${end ? ", fixed" : ", Alt plus arrow moves it"}`}
            className={`qzk-ws-stack-layer qzk-ws-k-${kind}${end ? " qzk-ws-fixed" : ""}${isSel(layer.id) ? " qzk-ws-sel" : ""}${dragging ? " qzk-ws-drag" : ""}`}
            style={color ? ({ "--qzk-layer": color } as CSSProperties) : undefined}
            transform={dragging ? `translate(0 ${drag.dy})` : undefined}
            onPointerDown={(e) => down(e, i)}
            onKeyDown={(e) => onKey(e, i)}
          >
            <title>{t ? `${layer.name}, ${t}` : layer.name}</title>
            {(stripes.get(i) ?? [{ y: y[i], h: h[i] }]).map((rect, k) => (
              <rect key={k} x={1} y={rect.y + 0.5} width={STACK_W - 2} height={Math.max(1, rect.h - 1)} rx={2} />
            ))}
          </g>
        );
      })}
      {slot !== null && <line className="qzk-ws-drop" x1={0} x2={STACK_W} y1={slot} y2={slot} />}
    </svg>
  );
}
