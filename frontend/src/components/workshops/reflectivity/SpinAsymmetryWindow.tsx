// Spin asymmetry as its own small tool window (it was a mode of the reflectivity window). SA =
// (R++ - R--)/(R++ + R--) from two measured spin channels; the view and its rules are unchanged.
// "Open in Spin asymmetry" on a saved result remounts it per session so it seeds afresh.

import ToolWindow from "../../overlays/ToolWindow";
import { lazyRegion } from "../../../lib/lazyRegion";
import { useApp } from "../../../store/useApp";
import { useReopenScope } from "../resultcommit/useReopenSession";

const SpinAsymmetryView = lazyRegion(() => import("./SpinAsymmetryView"), "Spin asymmetry");

export default function SpinAsymmetryWindow() {
  const setOpen = useApp((s) => s.setSpinAsymmetryOpen);
  const reopenNonce = useReopenScope("spin-asymmetry");
  return (
    <ToolWindow id="spin-asymmetry" title="Spin asymmetry" width={480} onClose={() => setOpen(false)}>
      <SpinAsymmetryView key={reopenNonce} />
    </ToolWindow>
  );
}
