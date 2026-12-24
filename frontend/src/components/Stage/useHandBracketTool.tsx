// The gestures of the brackets placed by hand over a statistics plot (plan item 53, S25), on the focused flat plot: the two-click tool (armed
// by Insert > Significance bracket or by a right-click on a group), dragging a bracket up or down, and the right-click menu of a bracket.
// Everything is read through the painters' own frame (`statSigHit`, `statNoteFrame`), the writers are `store/sigHandActions` (one undo step each).
// The marks themselves are drawn by the plot's painter from `ComparisonMarks` (`statHandLayout`): this only picks, moves and opens menus.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { handList, addHandBracket, moveHandBracket, removeHandBracket, type HandMode } from "../../store/sigHandActions";
import { armSigBracket, disarmSigBracket, useSigBracketTool } from "../../store/sigBracketTool";
import { openFigureDialog } from "../../store/figureDialogs";
import { useApp } from "../../store/useApp";
import ContextMenu, { type ContextMenuItem } from "../overlays/ContextMenuLazy";
import { isCategorical } from "./statCompareLayout";
import { groupAt } from "./statHandHit";
import { detachedEnds } from "./statHandLayout";
import { noteFrame, hasFrame } from "./statNoteFrame";
import type { StatDrawData, StatPainted } from "./statRender";
import { sigFrame, sigMarkHit } from "./statSigHit";
import { ownerWin } from "../../lib/ownDocument";

interface Args {
  hostRef: RefObject<HTMLDivElement | null>;
  data: StatDrawData | null;
  painted: StatPainted | null;
  /** The focused flat plot only (a facet panel, a background window and a fixed page take no bracket). */
  enabled: boolean;
  onTouched: () => void;
}

const DRAG_MIN = 3;

export function useHandBracketTool({ hostRef, data, painted, enabled, onTouched }: Args): { extraItems: (clientX: number, clientY: number) => ContextMenuItem[]; overlay: ReactNode } {
  const tool = useSigBracketTool();
  const setStatus = useApp((s) => s.setStatus);
  const [ghost, setGhost] = useState<{ x1: number; x2: number; y: number } | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);
  const live = useRef({ data, painted, tool, onTouched, setStatus });
  live.current = { data, painted, tool, onTouched, setStatus };
  const mode = data && isCategorical(data) ? (data.mode as HandMode) : null;

  const size = (host: HTMLElement): [number, number] => [host.clientWidth || 600, host.clientHeight || 400];
  const at = (host: HTMLElement, e: MouseEvent): [number, number] => {
    const b = host.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  };

  useEffect(() => {
    if (!tool.armed) return;
    const esc = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      disarmSigBracket();
      live.current.setStatus("");
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [tool.armed]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !enabled || !mode) return;
    const onClick = (e: MouseEvent): void => {
      const { tool: t, data: d } = live.current;
      if (!t.armed) return;
      const [x, y] = at(host, e);
      const [w, h] = size(host);
      e.stopPropagation();
      e.preventDefault();
      live.current.onTouched();
      const g = groupAt(d, w, h, x, y);
      if (!g || g.label === t.first) return;
      const st = { setStatus: live.current.setStatus };
      if (t.first === null) {
        armSigBracket(g.label);
        st.setStatus(`Significance bracket: "${g.label}" and ... click the second group (Esc cancels)`);
        return;
      }
      const r = addHandBracket(mode, t.first, g.label);
      disarmSigBracket();
      st.setStatus("error" in r ? r.error : "Significance bracket added: drag it to move it, double-click to edit its text and look");
    };
    const onDown = (e: MouseEvent): void => {
      const { tool: t, data: d } = live.current;
      if (t.armed || e.button !== 0) return;
      const [x, y] = at(host, e);
      const [w, h] = size(host);
      const hit = sigMarkHit(d, w, h, x, y);
      const id = hit?.hand;
      const f = sigFrame(d, w, h);
      const br = d && "comparisons" in d ? d.comparisons?.brackets.find((b) => b.hand === id) : undefined;
      if (!id || !f || !br) return;
      e.stopPropagation();
      e.preventDefault(); // not "touched": a double-click on the bracket still opens its popup
      const [x1, x2] = [f.cx(br.a), f.cx(br.b)];
      const clampY = (py: number): number => Math.min(f.rect.y + f.rect.h, Math.max(f.rect.y, py));
      let moved = false;
      const win = ownerWin(host);
      const move = (m: MouseEvent): void => {
        const [, py] = at(host, m);
        if (Math.abs(py - y) >= DRAG_MIN) moved = true;
        if (moved) setGhost({ x1, x2, y: clampY(py) });
      };
      const up = (m: MouseEvent): void => {
        win.removeEventListener("mousemove", move);
        win.removeEventListener("mouseup", up);
        setGhost(null);
        if (!moved) return;
        live.current.onTouched();
        const nf = noteFrame(live.current.data, live.current.painted);
        if (!hasFrame(nf)) return;
        const v = nf.yVal(clampY(at(host, m)[1]));
        if (Number.isFinite(v)) moveHandBracket(mode, id, v);
      };
      win.addEventListener("mousemove", move);
      win.addEventListener("mouseup", up);
    };
    const onMenu = (e: MouseEvent): void => {
      const d = live.current.data;
      const [x, y] = at(host, e);
      const [w, h] = size(host);
      const hit = sigMarkHit(d, w, h, x, y);
      if (!hit || (!hit.hand && !hit.bracket)) return;
      e.preventDefault();
      e.stopPropagation();
      const items: ContextMenuItem[] = [];
      if (hit.hand) {
        const id = hit.hand;
        const rec = handList(mode).find((r) => r.id === id);
        items.push(
          { label: "Format bracket…", run: () => openFigureDialog({ kind: "statSigHand", mode, id }) },
          { label: "Reset height", run: () => moveHandBracket(mode, id, undefined), disabled: rec?.y === undefined, title: "Back to the automatic height, clear of the data and the other brackets" },
          { separator: true },
          { label: "Delete bracket", run: () => removeHandBracket(mode, id) },
        );
      } else if (hit.bracket && isCategorical(d)) {
        const b = hit.bracket;
        const ends = detachedEnds(d, b.a, b.b);
        items.push({
          label: "Detach to a hand bracket", disabled: !ends,
          title: ends ? "Keeps its text and height, and stops following the test: you can edit and move it" : "Its two groups are not on the graph",
          run: () => {
            const r = ends ? addHandBracket(mode, ends[0], ends[1], b.label, b.y) : { error: "Its two groups are not on the graph" };
            if ("error" in r) live.current.setStatus(r.error);
          },
        });
      }
      items.push({ label: "Significance marks…", run: () => openFigureDialog({ kind: "statSig", mode }) });
      setMenu({ x: e.clientX, y: e.clientY, items });
    };
    host.addEventListener("click", onClick, true);
    host.addEventListener("mousedown", onDown, true);
    host.addEventListener("contextmenu", onMenu, true);
    return () => {
      host.removeEventListener("click", onClick, true);
      host.removeEventListener("mousedown", onDown, true);
      host.removeEventListener("contextmenu", onMenu, true);
    };
  }, [hostRef, enabled, mode]);

  /** The items a right-click on a group adds to the plot's own menu. */
  const extraItems = (clientX: number, clientY: number): ContextMenuItem[] => {
    const host = hostRef.current;
    if (!host || !enabled || !mode) return [];
    const b = host.getBoundingClientRect();
    const [w, h] = size(host);
    const g = groupAt(data, w, h, clientX - b.left, clientY - b.top, 0.35);
    if (!g) return [];
    const first = tool.armed ? tool.first : null;
    if (first !== null && first !== g.label) {
      return [{ label: `Bracket from "${first}" to "${g.label}"`, run: () => { const r = addHandBracket(mode, first, g.label); disarmSigBracket(); if ("error" in r) setStatus(r.error); } }];
    }
    return [{ label: `Significance bracket from "${g.label}"…`, run: () => { armSigBracket(g.label); setStatus(`Significance bracket from "${g.label}": click or right-click the second group (Esc cancels)`); } }];
  };

  const overlay = (
    <>
      {ghost && <div data-testid="hand-bracket-ghost" style={{ position: "absolute", left: Math.min(ghost.x1, ghost.x2), width: Math.abs(ghost.x2 - ghost.x1), top: ghost.y, borderTop: "1px dashed var(--accent)", pointerEvents: "none" }} />}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} help={{ label: "plot series", query: "plot" }} onClose={() => setMenu(null)} />}
    </>
  );
  return { extraItems, overlay };
}
