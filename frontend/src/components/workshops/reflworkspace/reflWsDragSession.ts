// Reflectometry workspace: one drag, from the press to the release (or Escape), and the keyboard's steps. Not React.
//
// A drag is ONE Undo step: it opens its own gesture at the first movement (`end` then `record`), keeps it open on every move and
// closes it on release. Escape puts the old value back by taking that very step (`undo`), so it leaves nothing behind. A press
// that never moves writes nothing and takes no step. The listeners go on the document the pane lives in (a pane moved to a
// second monitor is another document), and Escape is taken before anything else sees it: it must not close the workspace.
// The scales are held (`frozen`) from the first movement to the end, so a curve that rescales cannot move under the pointer.

import { listen, ownerDoc } from "../../../lib/ownDocument";
import type { MagUnit } from "../../../lib/reflMagUnit";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { draggedValue, dragTarget, keyStep, scopeNote, typedValue, withinLimits, writeDrag, KIND_FIELD, type Axes, type DragKind } from "./reflWsDrag";
import { valueText } from "./reflWsDragHandles";
import { refuse, setDrag, useReflDrag, type Frozen } from "./reflWsDragState";
import { probeOf, widened } from "./reflWsDragWiden";
import { end, grab, record, undo } from "./reflWsUndo";
import type { SampleId } from "./reflWsTypes";

export interface DragArgs {
  layerId: string;
  kind: DragKind;
  /** The roughness arrow. */
  side?: -1 | 1;
  /** The chosen data set: the one whose own value changes when the value is not shared. */
  sample: SampleId;
  axes: Axes;
  unit: MagUnit;
  /** "Nickel thickness". */
  name: string;
}

const MOVE_PX = 3;
const KEY_HOLD_MS = 900;

const frozenOf = (a: Axes): Frozen => ({ x: [a.min, a.max], y: a.y, ...(a.y2 ? { y2: a.y2 } : {}) });

let keyTimer: ReturnType<typeof setTimeout> | null = null;

function write(args: DragArgs, value: number): void {
  const st = useReflWorkspace.getState();
  if (!st.model) return;
  const next = writeDrag(st.model, args.layerId, KIND_FIELD[args.kind], args.sample, value);
  if (next !== st.model) useReflWorkspace.setState({ model: next });
  // The held scale makes room, once, when the dragged thing nears its end (the pixels of the running drag are unchanged).
  const held = useReflDrag.getState().frozen;
  const at = held ? probeOf(next, args.layerId, args.kind, args.sample, value, args.unit) : null;
  const room = held && at ? widened(held, at.axis, at.v) : null;
  if (room) setDrag({ frozen: room });
}

/** Press on a handle. Returns false (and says why) when the value cannot be dragged. `el` is any element of the pane's document. */
export function beginDrag(e: { clientX: number; clientY: number; target?: EventTarget | null }, el: Element, args: DragArgs): boolean {
  const model = useReflWorkspace.getState().model;
  if (!model) return false;
  const t = dragTarget(model, args.layerId, args.kind, args.sample);
  if (!t.ok) {
    refuse(t.why);
    return false;
  }
  const doc = ownerDoc(el);
  const start = { x: e.clientX, y: e.clientY };
  const v0 = t.param.value;
  let began = false;
  let over = false;
  const offs: (() => void)[] = [];
  const finish = (keep: boolean): void => {
    if (over) return;
    over = true;
    offs.forEach((f) => f());
    if (began && !keep) undo();
    else end();
    setDrag({ active: false, frozen: null, readout: null });
  };
  offs.push(
    listen(doc, "pointermove", (ev: PointerEvent) => {
      if (ev.buttons === 0) return finish(true); // the release was lost
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      if (!began) {
        if (Math.hypot(dx, dy) < MOVE_PX) return;
        began = true;
        end();
        setDrag({ active: true, frozen: frozenOf(args.axes) });
      }
      const raw = draggedValue(args.kind, v0, dx, dy, args.axes, args.unit, args.side ?? 1);
      const value = typedValue(KIND_FIELD[args.kind], withinLimits(t.param, raw), args.unit);
      grab(`Drag ${args.name}`);
      write(args, value);
      setDrag({ readout: { kind: "value", text: `${args.name} ${valueText(args.kind, value, args.unit)}${scopeNote(model, args.layerId, args.kind, args.sample)}` } });
    }),
    listen(doc, "pointerup", () => finish(true)),
    listen(doc, "pointercancel", () => finish(false)),
    // The step stays open until the gesture ends, so end it when no release can come: a new press, or the window going away.
    listen(doc, "pointerdown", () => finish(true), true),
    ...(doc.defaultView ? [listen(doc.defaultView, "pagehide", () => finish(true))] : []),
    listen(
      doc,
      "keydown",
      (ev: KeyboardEvent) => {
        if (ev.key !== "Escape") return;
        ev.preventDefault();
        ev.stopPropagation();
        finish(false);
      },
      true,
    ),
  );
  return true;
}

/** One step of the keyboard on a handle: arrows, Shift for coarse. Steps close together are one Undo step. */
export function nudge(args: DragArgs, dir: -1 | 1, coarse: boolean): void {
  const model = useReflWorkspace.getState().model;
  if (!model) return;
  const t = dragTarget(model, args.layerId, args.kind, args.sample);
  if (!t.ok) return void refuse(t.why);
  const raw = t.param.value + dir * keyStep(args.kind, args.axes, args.unit, coarse);
  const value = typedValue(KIND_FIELD[args.kind], withinLimits(t.param, args.kind === "thickness" || args.kind === "roughness" ? Math.max(0, raw) : raw), args.unit);
  record(`Nudge ${args.name}`);
  setDrag({ active: true, frozen: useReflDrag.getState().frozen ?? frozenOf(args.axes), readout: { kind: "value", text: `${args.name} ${valueText(args.kind, value, args.unit)}${scopeNote(model, args.layerId, args.kind, args.sample)}` } });
  write(args, value);
  if (keyTimer) clearTimeout(keyTimer);
  keyTimer = setTimeout(() => {
    keyTimer = null;
    setDrag({ active: false, frozen: null, readout: null });
  }, KEY_HOLD_MS);
}
