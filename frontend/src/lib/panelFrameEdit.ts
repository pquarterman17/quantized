// The popup side of a frame of its own (lib/panelFrame.ts): the draft the Axis popup holds, how it reads back, and its write into
// `PanelView.frame` (a panel of an imported page, a cell of a panel window) or `PlotView.plotFrame` (a single plot). Lazy: only the popups import it.

import { setPanelView } from "../store/panelViewSet";
import { useApp } from "../store/useApp";
import { frameIssue, sameFrame, type PanelFrame } from "./panelFrame";
import { panelContext } from "./panelScope";

export interface FrameDraft { on: boolean; color: string; width: string }

export const frameDraftOf = (f: PanelFrame | undefined): FrameDraft => ({ on: !!f, color: f?.color ?? "", width: f?.width !== undefined ? String(f.width) : "" });

export const frameErrors = (d: FrameDraft): string[] => {
  const why = d.on ? frameIssue(d.color, d.width) : null;
  return why ? [why] : [];
};

const frameOfDraft = (d: FrameDraft): PanelFrame | undefined =>
  d.on ? { ...(d.color.trim() ? { color: d.color.trim().toLowerCase() } : {}), ...(d.width.trim() ? { width: Number(d.width) } : {}) } : undefined;

/** The panel's frame as it is now in the store. */
export const currentPanelFrame = (key: string): PanelFrame | undefined => panelContext(useApp.getState(), key)?.own?.frame;

/** Write the draft as the panel's frame (one history entry, folded into the popup session's step). False when nothing changed. */
export function commitPanelFrame(key: string, d: FrameDraft): boolean {
  const ctx = panelContext(useApp.getState(), key);
  if (!ctx || frameErrors(d).length) return false;
  const next = frameOfDraft(d);
  if (sameFrame(ctx.own?.frame, next)) return false;
  const { frame: _old, ...rest } = ctx.own ?? {};
  void _old;
  const view = next ? { ...rest, frame: next } : rest;
  return setPanelView(key, Object.keys(view).length ? view : undefined, "edit panel frame").ok;
}

/** The single plot's frame as it is now in the store. */
export const currentPlotFrame = (): PanelFrame | undefined => useApp.getState().plotFrame;

/** Write the draft as the single plot's frame (one history entry, folded into the popup session's step). False when nothing changed. */
export function commitPlotFrame(d: FrameDraft): boolean {
  const s = useApp.getState();
  if (frameErrors(d).length) return false;
  const next = frameOfDraft(d);
  if (sameFrame(s.plotFrame, next)) return false;
  s.recordHistory("edit plot frame");
  useApp.setState({ plotFrame: next });
  return true;
}
