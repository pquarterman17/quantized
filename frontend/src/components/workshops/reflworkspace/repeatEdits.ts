// Model pane: the repeat-group edits of one stack, as the layer table calls them. Each returns a sentence when the edit
// is refused (the table shows it), else null. The pure work is in lib/reflWsRepeatOps.

import type { WsLayer, WsModel } from "./reflWsTypes";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { groupRows, insertSuperlattice, moveGroup, patchDrift, patchTopInterface, setDrift, setRepeatCount, setTopInterface, ungroup, writeOut, type Stack } from "../../../lib/reflWsRepeatOps";

export interface RepeatEdits {
  group: (ids: string[], count: number) => string | null;
  ungroup: (groupId: string) => void;
  count: (groupId: string, count: number) => string | null;
  /** Turn the separate roughness of the group's top interface on or off. */
  top: (groupId: string, on: boolean) => void;
  topValue: (groupId: string, value: number) => void;
  /** Turn the drift of the group's periods on or off (off keeps its values). */
  drift: (groupId: string, on: boolean) => void;
  driftValue: (groupId: string, which: "thickness" | "roughness", value: number) => void;
  driftVary: (groupId: string, which: "thickness" | "roughness", vary: boolean) => void;
  moveGroup: (groupId: string, toIndex: number) => void;
  writeOut: (groupId: string) => string | null;
  /** Insert a period after `afterId`; the first new row is selected. */
  insert: (afterId: string, period: WsLayer[], count: number) => string | null;
}

/** Apply an edit that may be refused; the selection survives it. */
function run(edit: (m: WsModel) => WsModel | string, after?: (m: WsModel) => string | null): string | null {
  const st = useReflWorkspace.getState();
  if (!st.model) return null;
  const next = edit(st.model);
  if (typeof next === "string") return next;
  if (next === st.model) return null;
  const { selectedLayerId, selectedSample } = st;
  st.setModel(next);
  useReflWorkspace.getState().selectSample(selectedSample);
  useReflWorkspace.getState().selectLayer(after ? after(next) : selectedLayerId);
  return null;
}

export function repeatEditsFor(stack: Stack): RepeatEdits {
  const keep = (r: { model: WsModel } | string): WsModel | string => (typeof r === "string" ? r : r.model);
  return {
    group: (ids, count) => run((m) => keep(groupRows(m, stack, ids, count))),
    ungroup: (id) => void run((m) => ungroup(m, stack, id)),
    count: (id, count) => run((m) => setRepeatCount(m, stack, id, count)),
    top: (id, on) => void run((m) => setTopInterface(m, stack, id, on)),
    topValue: (id, value) => void run((m) => patchTopInterface(m, stack, id, { value })),
    drift: (id, on) => void run((m) => setDrift(m, stack, id, on)),
    driftValue: (id, which, value) => void run((m) => patchDrift(m, stack, id, which, { value })),
    driftVary: (id, which, vary) => void run((m) => patchDrift(m, stack, id, which, { vary })),
    moveGroup: (id, to) => void run((m) => moveGroup(m, stack, id, to)),
    writeOut: (id) => run((m) => writeOut(m, stack, id)),
    insert: (afterId, period, count) => {
      let first: string | null = null;
      const err = run(
        (m) => {
          const r = insertSuperlattice(m, stack, afterId, period, count);
          if (typeof r === "string") return r;
          first = r.ids[0];
          return r.model;
        },
        () => first,
      );
      return err;
    },
  };
}
