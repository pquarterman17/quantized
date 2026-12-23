// Reflectometry workspace: the thickness grip on the sample strip. The selected layer's surface-side edge can be dragged
// sideways: that layer's thickness changes, the layer below keeps its own and everything above shifts. Every repeat of a
// superlattice layer has one, and dragging any of them changes the layer in the period, so all the repeats move together.
// The same session as the plot's handles (reflWsDragSession); the strip never needs a scale of its own.

import type { MagUnit } from "../../../lib/reflMagUnit";
import type { PlotFrame } from "../SmallUPlot";
import { axesOf, dragTarget, KIND_TIP } from "./reflWsDrag";
import { valueText } from "./reflWsDragHandles";
import { beginDrag, nudge, type DragArgs } from "./reflWsDragSession";
import { setDrag, useReflDrag } from "./reflWsDragState";
import { shownValue } from "./reflWsCells";
import type { StripRect } from "./reflWsStrip";
import type { SampleId, WsModel } from "./reflWsTypes";
import "./reflWsHandles.css";

export interface StripDrag {
  model: WsModel;
  sample: SampleId;
  unit: MagUnit;
}

export default function StripGrips({ rects, selectedId, frame, drag }: { rects: StripRect[]; selectedId: string | null; frame: PlotFrame; drag: StripDrag }) {
  const axes = axesOf(frame);
  if (!axes || !selectedId) return null;
  const target = dragTarget(drag.model, selectedId, "thickness", drag.sample);
  return (
    <>
      {rects
        .filter((r) => r.layer.layerId === selectedId && r.layer.kind === "film" && Number.isFinite(r.layer.to))
        .map((r) => {
          const name = `${r.layer.name} thickness`;
          const value = target.ok ? target.param.value : 0;
          const args: DragArgs = { layerId: selectedId, kind: "thickness", sample: drag.sample, axes, unit: drag.unit, name };
          const at = r.x + r.w;
          return (
            <button
              key={`grip-${r.layer.key}`}
              type="button"
              role="slider"
              className="qzk-wss-grip"
              data-testid="ws-strip-grip"
              data-locked={target.ok ? undefined : "true"}
              style={{ left: at }}
              aria-label={`${name}, drag handle`}
              aria-orientation="horizontal"
              aria-valuenow={shownValue("thickness", value, drag.unit)}
              aria-valuetext={valueText("thickness", value, drag.unit)}
              aria-description={target.ok ? KIND_TIP.thickness : target.why}
              title={target.ok ? `${KIND_TIP.thickness} (${name} ${valueText("thickness", value, drag.unit)})` : target.why}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                e.preventDefault();
                beginDrag(e, e.currentTarget, args);
              }}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                const dir = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
                if (!dir) return;
                e.preventDefault();
                e.stopPropagation();
                nudge(args, dir, e.shiftKey);
              }}
              onPointerEnter={() => useReflDrag.getState().readout === null && setDrag({ readout: { kind: "hint", text: target.ok ? KIND_TIP.thickness : target.why } })}
              onPointerLeave={() => useReflDrag.getState().readout?.kind === "hint" && setDrag({ readout: null })}
            />
          );
        })}
    </>
  );
}
