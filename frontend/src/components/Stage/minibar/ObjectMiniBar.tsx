// The small bar beside the curve or axis selected on the plot (GUI redesign
// 5.3, owner decision 5): its commonest settings, live, with the full popup
// one button away. It sits off the object (miniBarPlace.ts), follows zoom, pan
// and resize, and goes with the selection: Escape, another object, a click on
// empty plot, another tool or another graph.
//
// It must cost the plot no gesture. A wheel over it goes to what is under it;
// while a press that began on the plot is held it lets the pointer through;
// its own presses, double-clicks and right-clicks stay in it.
//
// The plot moves without telling an overlay, so a frame loop reads a cheap key
// and places the bar only when the key changes (as the selection halo does).

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import type uPlot from "uplot";

import { ownerDoc } from "../../../lib/ownDocument";
import { useLiveEditRun } from "../../../store/liveEditRun";
import type { PlotSelection } from "../../../store/plotSelection";
import { clearAllSelection } from "../../../store/plotSelectionHooks";
import AxisMiniBar from "./AxisMiniBar";
import CurveMiniBar from "./CurveMiniBar";
import { placeInput, placeKey, type ClickedAt } from "./miniBarGeometry";
import { placeMiniBar, type Pt } from "./miniBarPlace";
import "./miniBar.css";

/** One row, two, three. */
const WIDTHS = ["calc(100% - 12px)", "min(300px, calc(100% - 12px))", "min(222px, calc(100% - 12px))"];

interface Props {
  plotRef: RefObject<uPlot | null>;
  plotted: readonly number[];
  sel: Exclude<PlotSelection, { kind: "legend" }>;
  /** Where the click that selected a curve landed on it. */
  clicked: ClickedAt | null;
}

export default function ObjectMiniBar({ plotRef, plotted, sel, clicked }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const live = useLiveEditRun();

  useEffect(() => {
    let raf = 0;
    let last = "";
    let prev: Pt | null = null;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const bar = ref.current;
      const u = plotRef.current;
      const stage = bar?.parentElement;
      // Held still while the pointer goes through it: a drag must not chase it about.
      if (!bar || !stage || !u?.over || bar.dataset.through !== undefined) return;
      const size = () => ({ w: bar.offsetWidth, h: bar.offsetHeight });
      if (placeKey(u, stage, sel, plotted, size()) === last) return;
      // One row if it fits in the plot, else wrapped onto more, else over the title or the axis' numbers.
      let at: Pt | null = null;
      const input = placeInput(u, stage, sel, plotted, size(), clicked, prev);
      for (const insideOnly of [true, false]) {
        for (const width of at ? [] : WIDTHS) {
          bar.style.maxWidth = width;
          at = placeMiniBar({ ...input, bar: size(), insideOnly });
          if (at) break;
        }
      }
      last = placeKey(u, stage, sel, plotted, size());
      prev = at;
      bar.toggleAttribute("data-off", at === null);
      if (at) Object.assign(bar.style, { left: `${Math.round(at[0])}px`, top: `${Math.round(at[1])}px` });
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [plotRef, plotted, sel, clicked]);

  useEffect(() => {
    const bar = ref.current;
    const stage = bar?.parentElement;
    if (!bar || !stage) return;
    const doc = ownerDoc(bar);
    const release = () => bar.removeAttribute("data-through");
    const press = (e: Event) => void (!bar.contains(e.target as Node) && bar.setAttribute("data-through", ""));
    // The wheel zooms or pans what the bar floats over. Not passive: the page must not scroll instead.
    const wheel = (e: WheelEvent) => {
      if (!e.isTrusted && e.target !== bar && !bar.contains(e.target as Node)) return;
      const under = doc.elementsFromPoint?.(e.clientX, e.clientY).find((el) => stage.contains(el) && el !== stage && !bar.contains(el));
      if (!under) return;
      e.preventDefault();
      e.stopPropagation();
      under.dispatchEvent(new WheelEvent("wheel", e));
    };
    stage.addEventListener("pointerdown", press, true);
    const ends = ["pointerup", "pointercancel", "dragend"] as const;
    for (const t of ends) doc.addEventListener(t, release, true);
    bar.addEventListener("wheel", wheel, { passive: false });
    return () => {
      stage.removeEventListener("pointerdown", press, true);
      for (const t of ends) doc.removeEventListener(t, release, true);
      bar.removeEventListener("wheel", wheel);
    };
  }, []);

  // Focus goes back to where it came from when the bar closes under it, never to the page's body.
  const from = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const bar = ref.current;
    return () => {
      if (!bar?.contains(ownerDoc(bar).activeElement)) return;
      const stage = bar.parentElement;
      const back = from.current?.isConnected ? from.current : stage?.querySelector<HTMLElement>(".u-axis[tabindex], .qzk-legend[tabindex]");
      back?.focus({ preventScroll: true });
    };
  }, []);

  const own = { onMouseDown: stop, onDoubleClick: stop, onClick: stop };
  return (
    <div
      ref={ref}
      className="qzk-glass qzk-obj-bar"
      role="toolbar"
      aria-label={sel.kind === "axis" ? "Axis settings" : "Curve settings"}
      data-off=""
      {...own}
      {...live}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onFocus={(e) => {
        const was = e.relatedTarget as HTMLElement | null;
        if (was && !e.currentTarget.contains(was)) from.current = was;
      }}
      onKeyDown={(e) => {
        live.onKeyDown(e);
        // In a text field the app leaves Escape to the field (lib/escapeStack.ts): here it closes the bar, as on its buttons.
        if (e.key === "Escape" && (e.target as HTMLElement).tagName === "INPUT" && !e.defaultPrevented) {
          e.preventDefault();
          e.stopPropagation();
          clearAllSelection();
        }
      }}
    >
      {sel.kind === "axis" ? <AxisMiniBar axis={sel.axis} /> : <CurveMiniBar channel={sel.channel} plotted={plotted} plotRef={plotRef} />}
    </div>
  );
}

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
