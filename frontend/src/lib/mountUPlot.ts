// The one place a uPlot is built into a host element.
//
// uPlot decides what its third argument is with `then instanceof HTMLElement`
// of the MAIN window. A host that lives in another document (a desktop window
// of its own, plans/MULTI_WINDOW_PLAN.md) fails that test, uPlot calls the
// host as a function, and the constructor throws. The callback form has no
// such test, so a host of another document gets it. A host of the main
// document is passed through exactly as before.
//
// uPlot also ends a drag-zoom on a `mouseup` of the MAIN document, which a
// release in another window never reaches: the zoom box would stay open. For a
// foreign host the release is forwarded to the main document, once, and only
// for a drag that began on this plot.

import uPlot from "uplot";
import { listen, ownerDoc } from "./ownDocument";

export function mountUPlot(opts: uPlot.Options, data: uPlot.AlignedData, host: HTMLElement): uPlot {
  const doc = ownerDoc(host);
  // uPlot tests its host with the MAIN window's HTMLElement. A host built while its tool was in a window of its own and moved back
  // is in the main document with that window's classes, so the document is not the answer: the class is.
  if (host instanceof HTMLElement) return new uPlot(opts, data, host); // own-document: main-only (a host of the main window's own realm, as before)
  let off = (): void => undefined;
  const hooks = { ...opts.hooks, destroy: [...(opts.hooks?.destroy ?? []), () => off()] };
  const u = new uPlot({ ...opts, hooks }, data, (plot, init) => { // own-document: main-only (the callback form is the point)
    (host as Node).appendChild(plot.root); // (host is of another realm here: not narrowed to the main one)
    (init as () => void)();
  });
  const over = u.over as HTMLElement | undefined; // a test double has none
  if (over && doc !== document) {
    off = listen(over, "mousedown", () => {
      const end = listen(doc, "mouseup", (e) => {
        end();
        document.dispatchEvent(new MouseEvent("mouseup", e));
      }, true);
    });
  }
  return u;
}
