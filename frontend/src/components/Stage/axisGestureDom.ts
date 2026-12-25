// The DOM half of the axis gestures (lib/axisGesture.ts holds the maths): on a
// stage, every drawn uPlot axis strip can be dragged (middle third pans, an end
// third stretches that end), wheeled / pinched, and focused and driven from the
// keyboard. Events are delegated to the stage, so plot rebuilds need no
// re-binding; only the per-strip attributes (focus, name, range) are re-applied
// when a new plot appears. A gesture paints live with `u.setScale` and commits
// ONCE: on release for a drag, after a short idle for a wheel or key burst.

import type uPlot from "uplot";

import { keyIntent, panPx, rangeFromPx, stretchPx, wheelIntent, zoneAt, zoomPx, type AxisDomain, type AxisZone, type PxSpan } from "../../lib/axisGesture";
import { setActiveGestureCancel } from "../../lib/gestureCancel";
import { pendingViews } from "../../lib/pendingView";
import { ownerDoc } from "../../lib/ownDocument";

/** A gesture burst ends after this long with no further event. */
export const BURST_MS = 200;
const DRAG_PX = 3;
const MODIFIERS: ReadonlySet<string> = new Set(["Control", "Meta", "Shift", "Alt"]);

export interface AxisAdapter {
  /** The plots whose axes take gestures (not insets or other plots on the stage). */
  plots(): readonly uPlot[];
  /** Is this axis' range something the view saves? */
  enabled(u: uPlot, key: string): boolean;
  domain(u: uPlot, key: string): AxisDomain;
  /** Preferences > Interaction > Mouse wheel. Off leaves the wheel to the page, as over the plot area. */
  wheelEnabled(): boolean;
  /** "X axis, Temperature (K)". */
  name(u: uPlot, key: string): string;
  /** Save the range as ONE undo step; null returns the axis to auto. A string returned is announced instead of the
   *  usual words. */
  commit(u: uPlot, key: string, range: [number, number] | null, verb: "pan" | "zoom" | "autoscale"): string | void;
  /** An imported page's panel: its "auto" is the import's range, not a fit to the data. */
  imported(u: uPlot): boolean;
  /** Open the axis' settings (Enter on a focused axis). */
  open(u: uPlot, key: string): void;
  announce(text: string): void;
}

interface Axis {
  u: uPlot;
  key: string;
  el: HTMLElement;
  horizontal: boolean;
  len: number;
}

type AxisEl = HTMLElement & { __qzAxisKey?: string };

const isHorizontal = (u: uPlot, key: string) => (u.scales[key]?.ori ?? (key === "x" ? 0 : 1)) === 0;

function limits(u: uPlot, key: string): [number, number] | null {
  const { min, max } = u.scales[key] ?? {};
  return min != null && max != null ? [min, max] : null;
}

/** The new limits of pixel span `px` on `a`, or null when invalid. */
function rangeOf(a: Axis, adapter: AxisAdapter, px: PxSpan, keep?: "start" | "end"): [number, number] | null {
  const cur = limits(a.u, a.key);
  return cur && rangeFromPx((p) => a.u.posToVal(p, a.key), px, a.len, cur, adapter.domain(a.u, a.key), keep);
}

/** Paint `range` on `a`, holding every other scale (an auto scale would re-fit to the new window). */
function paint(a: Axis, range: [number, number]): void {
  a.u.batch(() => {
    for (const k of Object.keys(a.u.scales)) {
      const r = k === a.key ? range : limits(a.u, k);
      if (r) a.u.setScale(k, { min: r[0], max: r[1] });
    }
  });
}

/** A value as the axis writes it (a date axis' ticks read as dates), else five figures. */
function valueText(u: uPlot, key: string, v: number): string {
  if (!u.scales[key]?.time) return String(Number(v.toPrecision(5)));
  const d = new Date(v * 1000);
  return Number.isNaN(d.getTime()) ? String(v) : d.toISOString().slice(0, 19).replace("T", " ");
}

export function attachAxisGestures(stage: HTMLElement, adapter: AxisAdapter): () => void {
  const doc = ownerDoc(stage);
  let burst: { a: Axis; verb: "pan" | "zoom"; range: [number, number]; timer: number } | null = null;
  let dragging = false;
  let focused: { plot: number; key: string } | null = null;

  const axisOf = (target: EventTarget | null): Axis | null => {
    const el = (target as Element | null)?.closest?.(".u-axis") as AxisEl | null;
    const key = el?.__qzAxisKey;
    if (!el || !key) return null;
    const u = adapter.plots().find((p) => p.root.contains(el));
    if (!u?.scales[key] || !limits(u, key) || !adapter.enabled(u, key)) return null;
    const horizontal = isHorizontal(u, key);
    const len = horizontal ? u.over.clientWidth : u.over.clientHeight;
    return len > 0 ? { u, key, el, horizontal, len } : null;
  };
  const posOf = (a: Axis, e: MouseEvent): number => {
    const r = a.u.over.getBoundingClientRect();
    return a.horizontal ? e.clientX - r.left : e.clientY - r.top;
  };

  const describe = (u: uPlot, key: string): string => {
    const lim = limits(u, key);
    if (!lim) return adapter.name(u, key);
    return `${adapter.name(u, key)}, ${valueText(u, key, lim[0])} to ${valueText(u, key, lim[1])}`;
  };
  const label = (u: uPlot, key: string, el: HTMLElement) => {
    const home = adapter.imported(u) ? "Home returns to the imported range" : "Home autoscales";
    const text = `${describe(u, key)}. Arrows pan, plus and minus zoom, ${home}, Enter opens its settings`;
    if (el.getAttribute("aria-label") !== text) el.setAttribute("aria-label", text);
  };

  const settleBurst = (drop?: boolean) => {
    pendingViews.delete(settleBurst);
    if (drop && burst) window.clearTimeout(burst.timer);
    if (drop) burst = null;
    if (!burst) return;
    const { a, verb, range, timer } = burst;
    burst = null;
    window.clearTimeout(timer);
    const said = adapter.commit(a.u, a.key, range, verb);
    adapter.announce(said ?? `${adapter.name(a.u, a.key)}, ${valueText(a.u, a.key, range[0])} to ${valueText(a.u, a.key, range[1])}`);
  };
  const flush = () => settleBurst();
  /** One step of a wheel / key burst. A step on another axis commits the previous burst first. */
  const step = (a: Axis, verb: "pan" | "zoom", px: PxSpan) => {
    if (burst && (burst.a.u !== a.u || burst.a.key !== a.key || burst.verb !== verb)) flush();
    const range = rangeOf(a, adapter, px);
    if (!range) return;
    paint(a, range);
    if (burst) window.clearTimeout(burst.timer);
    burst = { a, verb, range, timer: window.setTimeout(flush, BURST_MS) };
    pendingViews.add(settleBurst);
    label(a.u, a.key, a.el);
  };

  const cursorFor = (zone: AxisZone, horizontal: boolean) => (zone === "pan" ? "grab" : horizontal ? "ew-resize" : "ns-resize");
  const tip = () => `Drag to pan · drag near an end to stretch it · ${adapter.wheelEnabled() ? "wheel to zoom · " : ""}double-click for settings`;
  const hover = (e: MouseEvent) => {
    if (dragging) return;
    const a = axisOf(e.target);
    if (!a) return;
    const zone = e.shiftKey ? "pan" : zoneAt(posOf(a, e), a.len);
    a.el.title = tip(); // the wheel preference can change while the plot stays up
    a.el.style.cursor = cursorFor(zone, a.horizontal);
    a.el.dataset.zone = zone;
  };

  const down = (e: MouseEvent) => {
    if (e.button !== 0) return;
    const a = axisOf(e.target);
    if (!a) return;
    e.preventDefault(); // no text selection, and no focus ring for a mouse drag
    flush();
    const grabbed = posOf(a, e);
    const zone = e.shiftKey ? "pan" : zoneAt(grabbed, a.len);
    const start = limits(a.u, a.key)!;
    const others = Object.keys(a.u.scales).map((k) => [k, limits(a.u, k)] as const);
    const origin = [e.clientX, e.clientY];
    let last = grabbed;
    let range: [number, number] | null = null;
    const cursor = zone === "pan" ? "grabbing" : cursorFor(zone, a.horizontal);
    const move = (ev: MouseEvent) => {
      if (!dragging) {
        if (Math.hypot(ev.clientX - origin[0], ev.clientY - origin[1]) < DRAG_PX) return; // a click or double-click
        dragging = true;
        doc.documentElement.dataset.qzAxisDrag = cursor;
      }
      // Incremental: each step reads the transform as drawn now. A refused step leaves `last`, so coming back resumes.
      const at = posOf(a, ev);
      const px = zone === "pan" ? panPx(a.len, at - last) : stretchPx(a.len, last, at, zone);
      const next = rangeOf(a, adapter, px, zone === "pan" ? undefined : zone === "start" ? "end" : "start");
      if (!next) return;
      paint(a, next);
      range = next;
      // A stretch dragged onto the fixed end is held short of it; keep measuring from where the grip really is.
      const fixed = zone === "start" ? a.len : zone === "end" ? 0 : null;
      last = fixed === null || Math.abs(at - fixed) >= 8 ? at : last;
    };
    const held = (drop?: boolean) => { // Ctrl+Z waits for the release (lib/pendingView)
      if (drop) cancel();
      return dragging;
    };
    pendingViews.add(held);
    const finish = () => {
      pendingViews.delete(held);
      doc.removeEventListener("mousemove", move);
      doc.removeEventListener("mouseup", up);
      delete doc.documentElement.dataset.qzAxisDrag;
      setActiveGestureCancel(null);
      dragging = false;
    };
    const up = () => {
      finish();
      if (!range || (range[0] === start[0] && range[1] === start[1])) return;
      adapter.commit(a.u, a.key, range, zone === "pan" ? "pan" : "zoom");
      label(a.u, a.key, a.el);
    };
    doc.addEventListener("mousemove", move);
    doc.addEventListener("mouseup", up);
    const cancel = () => {
      finish();
      a.u.batch(() => others.forEach(([k, r]) => r && a.u.setScale(k, { min: r[0], max: r[1] })));
    };
    setActiveGestureCancel(cancel);
  };

  const wheel = (e: WheelEvent) => {
    const el = (e.target as Element | null)?.closest?.(".u-axis") as AxisEl | null;
    if (!el?.__qzAxisKey || !adapter.wheelEnabled()) return;
    e.preventDefault(); // over an axis the wheel (and pinch) never scrolls or zooms the page
    const a = axisOf(el);
    if (!a) return;
    const intent = wheelIntent(e, a.horizontal);
    if (!intent) return;
    if (intent.kind === "pan") return step(a, "pan", panPx(a.len, intent.delta));
    step(a, "zoom", zoomPx(a.len, Math.min(a.len, Math.max(0, posOf(a, e))), intent.factor));
  };

  const keydown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const a = axisOf(e.target);
    if (!a) return;
    if (e.key === "Enter") {
      e.preventDefault();
      flush();
      return adapter.open(a.u, a.key);
    }
    const intent = keyIntent(e.key, a.horizontal, a.len);
    if (!intent) return;
    e.preventDefault(); // also keeps the arrows from the global dataset stepping
    e.stopPropagation();
    if (intent === "auto") {
      flush();
      const said = adapter.commit(a.u, a.key, null, "autoscale");
      adapter.announce(said ?? `${adapter.name(a.u, a.key)} autoscaled`);
      return;
    }
    step(a, e.key.startsWith("Arrow") ? "pan" : "zoom", intent);
  };

  const focusin = (e: FocusEvent) => {
    const a = axisOf(e.target);
    if (!a) return;
    focused = { plot: adapter.plots().indexOf(a.u), key: a.key };
    label(a.u, a.key, a.el);
  };
  // A press or a key anywhere commits a pending burst FIRST: it may switch the dataset, autoscale, or undo. Not a held
  // modifier (it repeats its keydown), nor the arrows / plus / minus that continue the burst on its own axis.
  const settle = (e: Event) => {
    if (!burst || e.type === "pointerdown") return flush();
    const k = e as KeyboardEvent;
    if (MODIFIERS.has(k.key)) return;
    const { el, horizontal, len } = burst.a;
    const more = k.target === el && !k.ctrlKey && !k.metaKey && !k.altKey && keyIntent(k.key, horizontal, len);
    if (!more || more === "auto") flush();
  };
  // A focus or press anywhere else forgets the remembered axis (a rebuilt plot then steals nothing).
  const forget = (e: Event) => {
    if (!(e.target as Element | null)?.closest?.(".u-axis")) focused = null;
  };

  /** Make each new plot's axis strips focusable and named; give focus back after a rebuild (autoscale rebuilds). */
  const decorate = () => {
    adapter.plots().forEach((u, plot) => {
      for (const ax of u.axes ?? []) {
        const el = (ax as { _el?: AxisEl })._el;
        const key = ax.scale;
        if (!el || !key || el.__qzAxisKey === key || ax.show === false || !adapter.enabled(u, key)) continue;
        el.__qzAxisKey = key;
        el.dataset.qzAxis = key;
        el.tabIndex = 0;
        el.setAttribute("role", "application");
        el.setAttribute("aria-roledescription", "plot axis");
        el.title = tip();
        label(u, key, el);
        (u.hooks.draw ??= []).push(() => label(u, key, el));
        if (focused?.plot === plot && focused.key === key && (!doc.activeElement || doc.activeElement === doc.body)) el.focus({ preventScroll: true });
      }
    });
  };

  const observer = new MutationObserver(decorate);
  observer.observe(stage, { childList: true, subtree: true });
  decorate();
  stage.addEventListener("mousedown", down);
  stage.addEventListener("mousemove", hover);
  stage.addEventListener("wheel", wheel, { passive: false });
  stage.addEventListener("keydown", keydown);
  stage.addEventListener("focusin", focusin);
  stage.addEventListener("focusout", flush);
  doc.addEventListener("focusin", forget);
  doc.addEventListener("pointerdown", forget, true);
  doc.addEventListener("pointerdown", settle, true);
  doc.addEventListener("keydown", settle, true);
  return () => {
    flush();
    observer.disconnect();
    stage.removeEventListener("mousedown", down);
    stage.removeEventListener("mousemove", hover);
    stage.removeEventListener("wheel", wheel);
    stage.removeEventListener("keydown", keydown);
    stage.removeEventListener("focusin", focusin);
    stage.removeEventListener("focusout", flush);
    doc.removeEventListener("focusin", forget);
    doc.removeEventListener("pointerdown", forget, true);
    doc.removeEventListener("pointerdown", settle, true);
    doc.removeEventListener("keydown", settle, true);
  };
}
