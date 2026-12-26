// Mounts a small lazy popup (a context menu, a help popover) in the document that
// was clicked, without a mount point or a store flag in the eager app.

import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";

let close: (() => void) | null = null;

/** Show `render(close)`; any popup opened this way before is closed first. */
export function openFloating(doc: Document, render: (close: () => void) => ReactNode): void {
  close?.();
  const host = doc.body.appendChild(doc.createElement("div"));
  const root = createRoot(host);
  const done = () => {
    if (close !== done) return;
    close = null;
    // Deferred: a popup closes from inside its own event handler.
    queueMicrotask(() => {
      root.unmount();
      host.remove();
    });
  };
  close = done;
  root.render(render(done));
}

/** Test seam. */
export const closeFloating = (): void => close?.();
