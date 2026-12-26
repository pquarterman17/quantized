// The banner over a project that was brought back from the autosave without
// being asked (Preferences > General > On startup = Reopen last project): the
// work is on screen but in no file, and it says so until answered. Lazy, with
// its own root, like UnsavedCloseDialog.tsx.

import { createRoot } from "react-dom/client";

import { onLoadFailure, runLazy } from "../../lib/runLazy";

import { Button } from "../primitives";
import { useApp } from "../../store/useApp";
import { onWorkspaceReplace } from "../../store/workspaceReplace";
import Icon from "../primitives/Icon";
import { CLOSE } from "../../lib/glyphPaths";

export function RestoreBanner({ what, at, onClose }: { what: string; at: number; onClose: () => void }) {
  const saveAs = useApp((s) => s.saveWorkspaceToFile);
  return (
    // `data-live-region`: still reachable with a dialog open (lib/modalInert.ts).
    <div className="qzk-conn-banner qzk-restore-banner" role="status" data-live-region="">
      <span>{`Restored ${what} from the autosave of ${new Date(at).toLocaleString()}. This is the recovery copy, not a project file.`}</span>
      <Button onClick={() => void saveAs()}>Save as…</Button>
      <Button onClick={() => void runLazy("Closing the project…", () => import("../../lib/closeProject")).then((m) => m.closeProject("close project"), onLoadFailure)}>Close project</Button>
      <Button aria-label="Dismiss restore notice" onClick={onClose}><Icon d={CLOSE} /></Button>
    </div>
  );
}

let remove: (() => void) | null = null;

/** Show the banner until it is dismissed, the project is saved, or another replaces it.
 *  `replaced`: the restored project is gone already (it was replaced while this chunk loaded): no banner. */
export function showRestoreBanner(what: string, at: number, replaced?: () => boolean): () => void {
  remove?.();
  if (replaced?.()) return () => {};
  const host = document.body.appendChild(document.createElement("div")); // own-document: main-only (startup restore is the main window's)
  const root = createRoot(host);
  const close = () => {
    if (remove !== close) return;
    remove = null;
    offReplace();
    offStore();
    host.remove();
    queueMicrotask(() => root.unmount()); // never from inside its own render
  };
  remove = close;
  const offReplace = onWorkspaceReplace(close);
  const offStore = useApp.subscribe((s) => {
    if ((s.currentProject || s.browserFileName) && !s.projectDirty) close();
  });
  root.render(<RestoreBanner what={what} at={at} onClose={close} />);
  return close;
}
