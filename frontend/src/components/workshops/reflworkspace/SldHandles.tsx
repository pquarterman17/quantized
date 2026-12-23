// Reflectometry workspace: the handles of the selected layer, laid over the SLD plot. Drawn from the model's values (so a handle is
// under the pointer at once while the curves catch up) in the plot's own pixels. Quiet until the pointer is near one: the nearest
// handle lights before the press and its tip is the readout line, so which curve would be grabbed is always visible first.
// Each handle is also a focusable slider (arrows, Shift for coarse) named for its layer and value. The pointer listeners sit on the
// plot's box, in the capture phase, so a press on a handle is the drag's and any other press stays the plot's own (zoom, pick).

import { useEffect, useMemo, useRef } from "react";

import { listen } from "../../../lib/ownDocument";
import type { MagUnit } from "../../../lib/reflMagUnit";
import type { PlotFrame } from "../SmallUPlot";
import { axesOf, pickHandle, KIND_FIELD, type Axes, type DragKind } from "./reflWsDrag";
import { plotHandles, type Handle } from "./reflWsDragHandles";
import { beginDrag, nudge, type DragArgs } from "./reflWsDragSession";
import { setDrag, useReflDrag } from "./reflWsDragState";
import { shownValue } from "./reflWsCells";
import type { Strip } from "./reflWsStrip";
import type { SampleId, WsModel } from "./reflWsTypes";
import "./reflWsHandles.css";

const CURSOR: Record<DragKind, string> = { thickness: "ew-resize", roughness: "ew-resize", sld: "ns-resize", msld: "ns-resize" };

export const argsOf = (h: Pick<Handle, "kind" | "side" | "name">, layerId: string, sample: SampleId, axes: Axes, unit: MagUnit): DragArgs => ({ layerId, kind: h.kind, ...(h.side ? { side: h.side } : {}), sample, axes, unit, name: h.name });

function Knob({ h, lit }: { h: Handle; lit: boolean }) {
  const cls = `qzk-wsh${lit ? " qzk-wsh-lit" : ""}${h.locked ? " qzk-wsh-locked" : ""}`;
  if (h.kind === "thickness") {
    return (
      <g className={cls}>
        <line x1={h.cx} x2={h.cx} y1={h.ay} y2={h.by} className="qzk-wsh-line" />
        <rect x={h.cx - 3.5} y={h.cy - 15} width={7} height={30} rx={3.5} className="qzk-wsh-grip" />
      </g>
    );
  }
  if (h.kind === "roughness") {
    const s = h.side ?? 1;
    return <path className={`${cls} qzk-wsh-grip`} d={`M${h.cx - s * 4} ${h.cy - 6}L${h.cx + s * 4} ${h.cy}L${h.cx - s * 4} ${h.cy + 6}Z`} />;
  }
  return (
    <g className={cls}>
      <line x1={h.ax} x2={h.bx} y1={h.cy} y2={h.cy} className="qzk-wsh-line" />
      <rect x={h.cx - 13} y={h.cy - 3.5} width={26} height={7} rx={3.5} className="qzk-wsh-grip" />
    </g>
  );
}

/** `top`: how far below the box's top edge the plot starts (the plot's own pixels are measured from there). */
export default function SldHandles({ model, strip, layerId, sample, unit, frame, top = 0 }: { model: WsModel; strip: Strip; layerId: string; sample: SampleId; unit: MagUnit; frame: PlotFrame | null; top?: number }) {
  const root = useRef<HTMLDivElement>(null);
  const hover = useReflDrag((s) => s.hover);
  const axes = useMemo(() => axesOf(frame), [frame]);
  const handles = useMemo(() => (axes ? plotHandles(model, strip, layerId, sample, unit, axes) : []), [model, strip, layerId, sample, unit, axes]);
  const live = useRef({ handles, axes, layerId, sample, unit });
  live.current = { handles, axes, layerId, sample, unit };

  useEffect(() => {
    const host = root.current?.parentElement;
    if (!host) return;
    const at = (e: PointerEvent): { x: number; y: number } => {
      const r = root.current?.getBoundingClientRect() ?? host.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const offs = [
      listen(host, "pointermove", (e: PointerEvent) => {
        if (useReflDrag.getState().active) return;
        const { x, y } = at(e);
        const h = pickHandle(live.current.handles, x, y);
        host.style.cursor = h ? (h.locked ? "not-allowed" : CURSOR[h.kind]) : "";
        const cur = useReflDrag.getState();
        if (h?.id !== (cur.hover ?? undefined)) setDrag({ hover: h?.id ?? null });
        // A refusal stays up for its few seconds: moving on to another handle must not wipe the reason.
        if (cur.readout?.kind === "refusal") return;
        if (h) setDrag({ readout: { kind: "hint", text: h.locked ?? h.tip } });
        else if (cur.readout?.kind === "hint") setDrag({ readout: null });
      }),
      listen(host, "pointerleave", () => {
        if (useReflDrag.getState().active) return;
        host.style.cursor = "";
        setDrag({ hover: null, ...(useReflDrag.getState().readout?.kind === "hint" ? { readout: null } : {}) });
      }),
      listen(
        host,
        "pointerdown",
        (e: PointerEvent) => {
          if (e.button !== 0) return;
          const { handles: hs, axes: a, layerId: id, sample: sm, unit: un } = live.current;
          const { x, y } = at(e);
          const h = a ? pickHandle(hs, x, y) : null;
          if (!h || !a) return;
          // A press on a handle is the handle's, drag or refusal: it must not fall through and select the layer beside it.
          e.preventDefault();
          e.stopPropagation();
          if (beginDrag(e, host, argsOf(h, id, sm, a, un))) setDrag({ hover: h.id });
        },
        true,
      ),
    ];
    return () => {
      offs.forEach((f) => f());
      host.style.cursor = "";
      setDrag({ hover: null });
    };
  }, []);

  const press = (h: Handle, e: React.KeyboardEvent): void => {
    const a = live.current.axes;
    if (!a) return;
    const dir = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    nudge(argsOf(h, layerId, sample, a, unit), dir, e.shiftKey);
  };

  const place = { top } as const;
  if (!axes) return <div ref={root} className="qzk-wsh-root" style={place} />;
  return (
    <div ref={root} className="qzk-wsh-root" data-testid="ws-handles" style={place}>
      <svg className="qzk-wsh-svg" width="100%" height="100%" aria-hidden="true">
        {handles.map((h) => (
          <Knob key={h.id} h={h} lit={hover === h.id} />
        ))}
      </svg>
      {handles.map((h) => (
        <div
          key={h.id}
          role="slider"
          tabIndex={0}
          className="qzk-wsh-key"
          data-testid="ws-handle"
          data-kind={h.kind}
          data-locked={h.locked ? "true" : undefined}
          aria-label={`${h.name}, drag handle`}
          aria-valuenow={shownValue(KIND_FIELD[h.kind], h.value, unit)}
          aria-valuetext={h.valueText}
          aria-orientation={h.kind === "sld" || h.kind === "msld" ? "vertical" : "horizontal"}
          aria-description={h.locked ?? h.tip}
          style={{ left: h.cx - 8, top: h.cy - 8 }}
          onKeyDown={(e) => press(h, e)}
          onFocus={() => setDrag({ hover: h.id })}
          onBlur={() => setDrag({ hover: null })}
        />
      ))}
    </div>
  );
}
