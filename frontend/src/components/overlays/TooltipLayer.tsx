// Ported from fermiviewer frontend/src/components/overlays/TooltipLayer.tsx.
// One delegated listener shows a glass tooltip after a dwell for any element
// with [data-tip] (+ optional [data-tip-desc] one-line behaviour and
// [data-tip-key] keyboard shortcut). Mounted once at root.
//
// GUI_INTERACTION_PLAN #7 (plot-toolbar legibility): extended from the
// original single-line {label, hint} shape to a bold-NAME + one-line-
// BEHAVIOUR + optional-SHORTCUT tooltip, and from hover-only to hover-OR-
// focus (focusin/focusout, delegated the same way as mouseover/mouseout) so
// keyboard users tabbing through icon-only buttons get the same information
// sighted mouse users do. Escape dismisses immediately, without stopping
// propagation, so it never steals Escape from a dialog/menu that's also
// listening for it.

import { useEffect, useRef, useState } from "react";

import { lazyRegion } from "../../lib/lazyRegion";
import { useHelp } from "../../store/help";

export interface Tip {
  name: string;
  desc: string | null;
  hint: string | null;
  x: number;
  y: number;
  below: boolean;
}

const TooltipBubble = lazyRegion(() => import("./TooltipBubble"), "Tooltip");

const DWELL_MS = 400;

/** What has a tooltip: anything marked [data-tip], and every button's `title` (also while it is taken). */
const TIPPED = "[data-tip], button[title]:not([title='']), button[data-native-title]";

/** Takes the element's native `title` while its tip is up, so the browser does
 *  not draw a second bubble; `restoreTitle` puts it back. The attribute is left
 *  EMPTY, not removed: an empty title also keeps a titled container's bubble off
 *  the button. The text stays the accessible description meanwhile. */
function takeTitle(el: HTMLElement): void {
  const title = el.tagName === "BUTTON" ? el.getAttribute("title") : null;
  if (!title) return;
  el.setAttribute("data-native-title", title);
  el.setAttribute("title", "");
  if (!el.hasAttribute("aria-description") && title !== el.getAttribute("aria-label")) {
    el.setAttribute("aria-description", title);
    el.setAttribute("data-native-described", "");
  }
}

/** Forget a taken title, writing it back only if the placeholder is still there: React owns the attribute, so anything
 *  else (a new text, or no title at all) is its current value and must win. */
function restoreTitle(el: HTMLElement): void {
  const title = el.getAttribute("data-native-title");
  if (title === null) return;
  el.removeAttribute("data-native-title");
  if (el.getAttribute("title") === "") el.setAttribute("title", title);
  if (el.hasAttribute("data-native-described")) {
    el.removeAttribute("data-native-described");
    el.removeAttribute("aria-description");
  }
}

/** React changed a taken title under the pointer: drop the old text and take the new one, if there is one. */
function retakeTitle(el: HTMLElement): void {
  if (!el.hasAttribute("data-native-title") || el.getAttribute("title") === "") return;
  restoreTitle(el);
  takeTitle(el);
}

/** The button's words, without its decorative (aria-hidden) glyphs. */
function shownText(el: HTMLElement): string {
  return [...el.childNodes]
    .filter((n) => !(n.nodeType === 1 && (n as Element).getAttribute("aria-hidden") === "true"))
    .map((n) => n.textContent)
    .join("")
    .trim();
}

function readTip(el: HTMLElement): { name: string; desc: string | null; hint: string | null } | null {
  const marked = el.getAttribute("data-tip");
  const title = el.getAttribute("data-native-title") ?? (el.tagName === "BUTTON" ? el.getAttribute("title") : null);
  // A titled button with no mark: its name heads the tip, the title explains it.
  const own = marked ? null : (el.getAttribute("aria-label") ?? shownText(el)) || null;
  if (!marked && title) {
    const named = own && own.length > 1 && own !== title;
    return { name: named ? own : title, desc: named ? title : null, hint: null };
  }
  if (!marked) return null;
  const desc = el.getAttribute("data-tip-desc");
  const hint = el.getAttribute("data-tip-key");
  // A blocked button whose label is not one string is marked with its reason: head the tip with its words instead.
  const words = desc === marked ? shownText(el) : "";
  return words ? { name: words, desc, hint } : { name: marked, desc: desc === marked ? null : desc, hint };
}

/** `doc` is the document this delegate listens in and shows its tips in. The main window mounts one on its own
 *  document; a window of its own mounts another on its (a delegate on one document never hears the other). */
export default function TooltipLayer({ doc = document }: { doc?: Document }) {
  const [tip, setTip] = useState<Tip | null>(null);
  // "What is this?" mode reveals help INSTANTLY. Read through a ref so the one
  // delegated listener below sees the current value without re-subscribing.
  const whatIsThis = useHelp((s) => s.whatIsThis);
  const whatIsThisRef = useRef(whatIsThis);
  whatIsThisRef.current = whatIsThis;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clear = () => {
      if (timer) clearTimeout(timer);
      timer = undefined;
    };
    let taken: HTMLElement | null = null;
    // The taken button may change while the pointer rests on it (a job ends, a value is typed).
    const changes = new (doc.defaultView ?? globalThis).MutationObserver(() => {
      const el = taken;
      if (!el) return;
      retakeTitle(el);
      const body = readTip(el);
      if (!body) clear();
      setTip((t) => t && body && { ...t, ...body });
    });
    const schedule = (el: HTMLElement, now = false, hover = false) => {
      if (taken && taken !== el) restoreTitle(taken);
      taken = el;
      // Only a hover draws the native bubble; focus leaves the attribute where it is.
      if (hover) takeTitle(el);
      changes.disconnect();
      changes.observe(el, { attributeFilter: ["title", "data-tip", "data-tip-desc"] });
      if (!readTip(el)) return;
      const rect = el.getBoundingClientRect();
      clear();
      const show = () => {
        const body = readTip(el); // read when shown: the button may have changed during the dwell
        if (!body) return;
        const below = rect.top < 90; // flip below near the top edge
        setTip({
          ...body,
          x: rect.left + rect.width / 2,
          y: below ? rect.bottom + 8 : rect.top - 8,
          below,
        });
      };
      if (now || whatIsThisRef.current) show();
      else timer = setTimeout(show, DWELL_MS);
    };
    const dismiss = () => {
      clear();
      changes.disconnect();
      if (taken) restoreTitle(taken);
      taken = null;
      setTip(null);
    };
    const onOver = (e: MouseEvent) => {
      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>(TIPPED);
      if (el) schedule(el, false, true);
    };
    const onFocusIn = (e: FocusEvent) => {
      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>(TIPPED);
      if (el) schedule(el);
    };
    // A click on a disabled-with-reason button says why, at once.
    const onNow = (e: Event) => schedule(e.target as HTMLElement, true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    doc.addEventListener("mouseover", onOver);
    doc.addEventListener("mouseout", dismiss);
    doc.addEventListener("mousedown", dismiss);
    doc.addEventListener("focusin", onFocusIn);
    doc.addEventListener("focusout", dismiss);
    doc.addEventListener("keydown", onKey);
    doc.addEventListener("qz-tip-now", onNow);
    return () => {
      clear();
      changes.disconnect();
      if (taken) restoreTitle(taken);
      doc.removeEventListener("mouseover", onOver);
      doc.removeEventListener("mouseout", dismiss);
      doc.removeEventListener("mousedown", dismiss);
      doc.removeEventListener("focusin", onFocusIn);
      doc.removeEventListener("focusout", dismiss);
      doc.removeEventListener("keydown", onKey);
      doc.removeEventListener("qz-tip-now", onNow);
    };
  }, [doc]);

  return tip ? <TooltipBubble tip={tip} doc={doc} /> : null;
}
