// The stage's page-level text layer (F-368): the "(a)" labels Origin pins to the PAGE, drawn over the spatial panels, not
// inside any panel's canvas. Each sits at `lib/pageLabels.pageLabelXY` of its own panel's frame (`frames`, in host pixels,
// from `placeFramedPanels`), so it stays beside its panel in every fit mode and after a resize. A label can be selected
// (click), moved (drag), edited (double-click or Enter) and deleted (Delete), each one undo step (`lib/pageLabelEdit`).
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

import { addPageLabel, editPageLabel } from "../../lib/pageLabelEdit";
import ContextMenu from "../overlays/ContextMenuLazy";
import { openInPlaceText } from "../../store/inPlaceText";
import { nearestFrame } from "./pageLabelPlace";
import { seatPage } from "../../lib/legendAboveRoom";
import { sameBoxes, titleBoxes } from "../../lib/pageTitleBoxes";
import { clearLabelOfNumbers, numberBoxes } from "../../lib/pageLabelNumbersEdit";
import { clearLabelAt, pageLabelXY, type FrameRect, type PageLabel } from "../../lib/panelLayout";
import type { SpatialPanel } from "../../lib/multipanel";

interface Props {
  panels: readonly Pick<SpatialPanel, "pageLabels" | "sourceFigureIds">[];
  /** The label just added, to open for typing: the stage rebuilds its layer when the label lands, so the request outlives this mount. */
  typing?: { key: string | null; set: (key: string | null) => void };
  /** The layer's own element: its parent, the stage host, takes the right-click that adds a label. */
  target?: HTMLElement;
  frames: readonly FrameRect[];
  inkColor: string;
  fontSize: number;
}

const keyOf = (l: PageLabel) => `${l.figureId}:${l.index}`;

export default function PageTextLayer({ panels, frames, target, typing, inkColor, fontSize }: Props) {
  const [picked, setPicked] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(typing?.key ?? null);
  // a layer that opened a label for typing at mount has taken the request; one mounted without it leaves it alone
  const atMount = useRef(typing);
  useEffect(() => { if (atMount.current?.key) atMount.current.set(null); }, []);
  // A label to type (a double-click, Enter / F2, or a label just added) opens the shared in-place box over it: the same box, keys and
  // single undo step as every other plot text (store/inPlaceText.ts).
  useEffect(() => {
    if (!editing) return;
    const el = target?.querySelector<HTMLElement>(`[data-page-label="${editing}"]`);
    const l = panels.flatMap((p) => p.pageLabels ?? []).find((x) => keyOf(x) === editing);
    if (!el || !l) return; // a label just added is drawn on the next render: look again then
    setEditing(null);
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    openInPlaceText({
      box: { left: r.left, top: r.top, width: r.width, height: r.height },
      text: l.text,
      label: "Page label text",
      multiline: true,
      font: { family: cs.fontFamily, size: parseFloat(cs.fontSize), color: cs.color },
      onCommit: (text) => { if (text.trim()) editPageLabel(l.figureId, l.index, { text }); },
    });
  }, [editing, panels, target]);
  const [drag, setDrag] = useState<{ key: string; x0: number; y0: number; dx: number; dy: number } | null>(null);

  const [menu, setMenu] = useState<{ x: number; y: number; figureId: string; u: number; v: number } | null>(null);
  // The axis titles of every panel, measured after each render: a label touching one stands over its own frame (the export measures the same).
  const [titles, setTitles] = useState<FrameRect[]>([]);
  const [numbers, setNumbers] = useState<FrameRect[]>([]); // every panel's tick numbers: a label stands clear of them too
  useEffect(() => {
    const host = target?.parentElement;
    if (!host || !target) return;
    const measure = () => {
      const next = titleBoxes(host, target.getBoundingClientRect());
      setTitles((was) => (sameBoxes(was, next) ? was : next));
      const nums = numberBoxes(host, target.getBoundingClientRect());
      setNumbers((was) => (sameBoxes(was, nums) ? was : nums));
      seatPage(host); // the legends above the frames stand clear of the letters where they are now
    };
    const id = requestAnimationFrame(measure);
    const late = window.setTimeout(measure, 250); // a panel's canvas may draw after this layer's first frame
    return () => { cancelAnimationFrame(id); window.clearTimeout(late); };
  });
  const panelsRef = useRef({ panels, frames });
  panelsRef.current = { panels, frames };
  // A right-click on the page that no object claimed offers "Add label here": the label is pinned to the panel nearest the click, at the
  // click's place in that panel's frame (so it stays beside it in every fit mode, and the page export sends it).
  useEffect(() => {
    const host = target?.parentElement;
    if (!host) return;
    const onMenu = (e: MouseEvent) => {
      if (e.defaultPrevented || (e.target as Element).closest("input, textarea, select, [data-page-label]")) return;
      const { panels: ps, frames: fs } = panelsRef.current;
      const r = host.getBoundingClientRect();
      const px = { x: e.clientX - r.left, y: e.clientY - r.top };
      const at = nearestFrame(fs.slice(0, ps.length), px);
      const figureId = at < 0 ? undefined : ps[at]?.sourceFigureIds?.[0];
      if (!figureId) return;
      const f = fs[at]!;
      e.preventDefault();
      setMenu({ x: e.clientX, y: e.clientY, figureId, u: (px.x - f.left) / f.width, v: (px.y - f.top) / f.height });
    };
    host.addEventListener("contextmenu", onMenu);
    return () => host.removeEventListener("contextmenu", onMenu);
  }, [target]);
  const addHere = () => {
    if (!menu) return;
    const index = addPageLabel(menu.figureId, "Label", menu.u, menu.v);
    if (index === null) return;
    setEditing(`${menu.figureId}:${index}`);
    typing?.set(`${menu.figureId}:${index}`);
  };

  const commitDrag = (l: PageLabel, frame: FrameRect, shown: { x: number; y: number }, d: { dx: number; dy: number }) => {
    if (Math.hypot(d.dx, d.dy) < 3 || frame.width <= 0 || frame.height <= 0) return;
    editPageLabel(l.figureId, l.index, { u: (shown.x + d.dx - frame.left) / frame.width, v: (shown.y + d.dy - frame.top) / frame.height }); // from where it was SHOWN
  };
  const onKey = (e: KeyboardEvent, l: PageLabel) => {
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      e.stopPropagation(); // never reaches the app's own Delete (the active dataset)
      editPageLabel(l.figureId, l.index, null);
    } else if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      setEditing(keyOf(l));
    }
  };

  return (
    <>
      {menu && <ContextMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)} items={[{ label: "Add label here", run: addHere }]} help={{ label: "page labels", query: "text box" }} />}
      {panels.flatMap((panel, i) => {
        const frame = frames[i];
        if (!frame || !panel.pageLabels?.length) return [];
        return panel.pageLabels.map((l) => {
          const key = keyOf(l);
          // a label Origin set on its frame's edge or over its tick numbers stands over the frame (the export does the same)
          const { x, y } = clearLabelOfNumbers(clearLabelAt(frame, pageLabelXY(frame, l), l.text, fontSize, titles), l.text, fontSize, numbers, titles);
          const moving = drag?.key === key ? drag : null;
          const style: CSSProperties = {
            position: "absolute",
            left: x + (moving?.dx ?? 0),
            top: y + (moving?.dy ?? 0),
            color: inkColor,
            fontSize,
            lineHeight: 1.3,
            whiteSpace: "pre",
            pointerEvents: "auto",
            cursor: "default",
            zIndex: 3,
            outline: picked === key ? "1px dashed var(--accent)" : "none",
            outlineOffset: 2,
            userSelect: "none",
          };
          return (
            <div
              key={key}
              role="button"
              tabIndex={0}
              aria-label={`Page label ${l.text}`}
              data-page-label={key}
              style={style}
              onClick={() => setPicked(key)}
              onFocus={() => setPicked(key)}
              onBlur={() => setPicked((p) => (p === key ? null : p))}
              onDoubleClick={() => setEditing(key)}
              onKeyDown={(e) => onKey(e, l)}
              onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                setPicked(key);
                setDrag({ key, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0 });
              }}
              onPointerMove={(e) => {
                setDrag((d) => (d && d.key === key ? { ...d, dx: e.clientX - d.x0, dy: e.clientY - d.y0 } : d));
              }}
              onPointerUp={() => {
                if (drag?.key === key) commitDrag(l, frame, { x, y }, drag);
                setDrag(null);
              }}
            >
              {l.text}
            </div>
          );
        });
      })}
    </>
  );
}
