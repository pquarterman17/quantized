// A worksheet or map pane draws its own set into the Action bar: the state behind those controls (the formula, the
// cell block, the armed cut) lives in the pane, so the pane stays their React owner and only the place changes. The
// pane of any other window draws nothing.

import { useContext, useLayoutEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { BarWindow } from "../../lib/barPlacement";
import { useActionBar } from "../../store/actionBar";

export default function InActionBar({ children }: { children: ReactNode }) {
  const ref = useContext(BarWindow);
  const slot = useActionBar((s) => (ref !== null && s.target.ref === ref ? s.slot : null));
  useLayoutEffect(() => {
    if (!slot || ref === null) return;
    useActionBar.setState({ claimed: ref });
    return () => useActionBar.setState((s) => (s.claimed === ref ? { claimed: null } : {}));
  }, [slot, ref]);
  if (!slot) return null;
  // React events bubble through a portal to the pane: a right-click on the bar is not one on the map or the sheet.
  return createPortal(<div className="qzk-actionbar-pane" onContextMenu={(e) => e.stopPropagation()}>{children}</div>, slot);
}
