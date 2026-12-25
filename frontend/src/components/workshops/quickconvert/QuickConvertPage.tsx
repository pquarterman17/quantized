// The standalone converter: what `/convert` mounts (`qz convert --gui`, the
// right-click entry). Only the converter: no workspace, no Library, no plots,
// and none of the app's lazy chunks. The theme comes from the shared store's
// startup sync (importing it is what applies the data-* attributes).

import { useEffect } from "react";

import { hasDesktopShell } from "../../../lib/desktopBridge";
import { onLoadFailure, runLazy } from "../../../lib/runLazy";
import "../../../store/useApp";
import QuickConvertView from "./QuickConvertView";

export default function QuickConvertPage() {
  useEffect(() => {
    document.title = "Quick convert";
  }, []);
  // In a desktop window, closing asks while a conversion runs (lib/closeGuard.ts).
  useEffect(() => {
    if (!hasDesktopShell()) return;
    let gone = false;
    let disarm: (() => void) | undefined;
    runLazy("Loading close guard…", () => import("../../../lib/closeGuard"))
      .then((m) => {
        if (!gone) disarm = m.installCloseGuard();
      }, onLoadFailure);
    return () => {
      gone = true;
      disarm?.();
    };
  }, []);
  return (
    <main className="qzk-qc-page">
      {/* UX11-C N11: the page mounts only the converter, so give it a way back. */}
      <a className="qzk-qc-back" href="/">
        ← Back to Quantized
      </a>
      <h1>Quick convert</h1>
      <p className="qzk-qc-dim">Convert data files to CSV, Excel, HDF5 and more, without opening the full app.</p>
      <QuickConvertView prefill />
    </main>
  );
}
