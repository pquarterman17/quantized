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

type Delegate = typeof import("./tooltipDelegate");
let delegate: Delegate | undefined;

/** Fetch the delegate's chunk. Once it is here, a layer attaches as it mounts (tests await this first). */
export async function loadTooltips(): Promise<Delegate> {
  return (delegate ??= await import("./tooltipDelegate"));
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
    let detach: (() => void) | undefined;
    let gone = false;
    const attach = (m: Delegate) => {
      if (!gone) detach = m.attachTooltips(doc, setTip, () => whatIsThisRef.current);
    };
    if (delegate) attach(delegate);
    // A failed fetch leaves no tooltips until the next mount; it must not be an unhandled rejection.
    else void loadTooltips().then(attach, () => undefined);
    return () => {
      gone = true;
      detach?.();
    };
  }, [doc]);

  return tip ? <TooltipBubble tip={tip} doc={doc} /> : null;
}
