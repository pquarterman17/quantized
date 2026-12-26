// The half of `./animationExportOpen` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./animationExportOpen` re-exports it, so importers name that module.

import { useAnimationExport } from "./animationExportOpen";

export function closeAnimationExport(): void {
  useAnimationExport.setState({ seeds: null });
}
