// Mounts the paste preview and the import-problems card from their lazy chunk
// (plan 6.4). If the chunk will not load, nothing is added for a paste and each
// failed file's reason is still said, in a notification.

import { lazyRegion, useRegionLoaded } from "../../lib/lazyRegion";
import { useImportSurfaces } from "../../store/importSurfaces";
import { toast } from "../../store/toasts";
import { usePendingDialogGuard } from "./usePendingDialogGuard";

const Surfaces = lazyRegion(() => import("./import/ImportSurfaces"), "Import dialog");

const cancelPaste = (): void => useImportSurfaces.getState().paste?.answer("cancel");

function loadFailed(): void {
  const { paste, problems } = useImportSurfaces.getState();
  paste?.answer("cancel");
  if (paste) toast("The paste preview failed to load, so nothing was added. Try again.", "danger");
  if (problems.length) toast(problems.map((p) => p.headline).join(" "), "danger");
  useImportSurfaces.setState({ problems: [] });
}

export default function ImportSurfacesGate() {
  const pasting = useImportSurfaces((s) => s.paste !== null);
  const open = useImportSurfaces((s) => s.paste !== null || s.problems.length > 0);
  const ready = useRegionLoaded(Surfaces, open, loadFailed);
  usePendingDialogGuard(pasting && !ready, cancelPaste);
  return open && ready ? <Surfaces /> : null;
}
