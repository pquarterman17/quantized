// One row of the Action bar: the left groups, the name of the window they act on, More (only while something is in
// it), and the right cluster (Copy, Export, Layout), which never collapses. The name sits in the free space between
// them, so a longer one never moves a control.

import { useMemo, useRef } from "react";

import type { ContextMenuItem } from "../overlays/contextMenuTypes";
import { BarControlView, BarMenu, controlItems } from "./BarControls";
import type { BarControl, BarGroup } from "./barTypes";
import { useMinimizedControl } from "./layoutMenu";
import type { FitStep } from "./barFit";
import { useBarFit } from "./useBarFit";
import { useBarRoving } from "./useBarRoving";

const away = { position: "absolute", visibility: "hidden", pointerEvents: "none" } as const;

function Form({ name, controls, off }: { name: "full" | "compact"; controls: BarControl[]; off: boolean }) {
  return (
    <div className="qzk-bar-form" data-form={name} style={off ? away : undefined} aria-hidden={off || undefined} data-bar-hidden={off ? "" : undefined}>
      {controls.map((c) => <BarControlView key={c.id} control={c} />)}
    </div>
  );
}

export interface ActionBarRowProps {
  /** The window the bar acts on, or what stands in for one. */
  title: string;
  groups: BarGroup[];
  right: BarGroup[];
  steps: readonly FitStep[];
  /** No desk on screen (the idle bar): nothing to restore a window into. */
  idle?: boolean;
}

export default function ActionBarRow({ title, groups, right, steps, idle }: ActionBarRowProps) {
  const ref = useRef<HTMLDivElement>(null);
  const minimized = useMinimizedControl();
  const chip = idle ? null : minimized;
  // The chip takes room of its own: it is pinned like the right cluster, so its coming and going is a reason to fit again.
  const fit = useBarFit(ref, steps, `${groups.map((g) => g.id).join()} ${chip?.name ?? ""}`);
  const roving = useBarRoving(ref);
  const hidden = groups.filter((g) => fit.more.has(g.id));
  const more = useMemo(() => ({
    type: "menu" as const, id: "more", name: "More tools", text: "More",
    desc: "The tools that do not fit this window's width",
    items: (): ContextMenuItem[] => hidden.flatMap((g) => [{ header: g.label }, ...(g.compact ?? g.controls).flatMap(controlItems)]),
  }), [hidden]);
  const group = (g: BarGroup, pinned: boolean) => {
    const gone = !pinned && fit.more.has(g.id);
    const small = !pinned && fit.compact.has(g.id) && g.compact !== undefined;
    return (
      <div key={g.id} className="qzk-bar-group" role="group" aria-label={g.label} data-bar-group={g.id} aria-hidden={gone || undefined} data-gone={gone ? "" : undefined}>
        <Form name="full" controls={g.controls} off={gone || small} />
        {g.compact && !pinned && <Form name="compact" controls={g.compact} off={gone || !small} />}
      </div>
    );
  };
  return (
    <div ref={ref} className="qzk-bar-row" role="toolbar" aria-label={`Actions for ${title}`} onMouseDown={roving.onMouseDown} onFocus={roving.onFocus} onKeyDown={roving.onKeyDown}>
      {groups.map((g) => group(g, false))}
      <div data-bar-more="" className="qzk-bar-more" style={hidden.length ? undefined : away} aria-hidden={!hidden.length || undefined} data-bar-hidden={hidden.length ? undefined : ""}>
        <BarMenu spec={more} />
      </div>
      <span className="qzk-bar-target" data-testid="bar-target" title={title}>{title}</span>
      {chip && group({ id: "minimized", label: "Minimized graphs", controls: [chip] }, true)}
      {right.map((g) => group(g, true))}
    </div>
  );
}
