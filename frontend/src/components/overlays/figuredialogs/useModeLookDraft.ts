// The draft behind the violin, strip and paired look popups (plan item 53): the look of one group and the "all groups" look, edited together,
// saved on `PlotView.statMarks[mode].seriesLooks` by the group's name (the key `*` is every group, `lib/boxLook`), one undo step per popup session
// (`useApplySession`). The paired plot has one look for the whole plot: it works on "all" only.

import { useState } from "react";

import { ALL_GROUPS, levelKey, normalizeBoxLooks, type BoxLook, type BoxLooks } from "../../../lib/boxLook";
import { useApplySession } from "../../../lib/useApplySession";
import { setStatMarks } from "../../../store/statLevelOptions";
import { useApp } from "../../../store/useApp";

export type LookMode = "violin" | "strip" | "paired";

/** `look` with `patch` laid over it; a key set to undefined is removed. */
export function mergedLook(look: BoxLook, patch: Partial<BoxLook>): BoxLook {
  const out: Record<string, unknown> = { ...look, ...patch };
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out as BoxLook;
}

/** `extra` runs inside the same apply session (the Labels tab's rule), so the look and it are one undo step. */
export function useModeLookDraft(mode: LookMode, label: string, undoLabel: string, extra?: (undoLabel: string) => void) {
  const stored = useApp((s) => s.statMarks[mode]);
  const all0 = normalizeBoxLooks(stored?.seriesLooks) ?? {};
  const key = mode === "paired" ? ALL_GROUPS : levelKey(label);
  const [scope, setScope] = useState<"group" | "all">(mode === "paired" ? "all" : "group");
  const [drafts, setDrafts] = useState<{ group: BoxLook; all: BoxLook }>({ group: mode === "paired" ? {} : (all0[key] ?? {}), all: all0[ALL_GROUPS] ?? {} });
  const inSession = useApplySession(undoLabel);
  const look = drafts[scope];
  const set = (patch: Partial<BoxLook>): void => setDrafts((d) => ({ ...d, [scope]: mergedLook(d[scope], patch) }));
  /** A field of the whole plot (the kernel's bandwidth): always the "all groups" look. */
  const setAll = (patch: Partial<BoxLook>): void => setDrafts((d) => ({ ...d, all: mergedLook(d.all, patch) }));
  const apply = (): boolean => {
    const next: BoxLooks = { ...all0 };
    for (const [k, d] of [[key, drafts.group], [ALL_GROUPS, drafts.all]] as const) {
      if (Object.keys(d).length) next[k] = d;
      else delete next[k];
    }
    inSession(() => {
      setStatMarks(mode, { seriesLooks: Object.keys(next).length ? next : undefined }, undoLabel);
      extra?.(undoLabel);
    });
    return true;
  };
  return { scope, setScope, look, drafts, set, setAll, apply, stored };
}
