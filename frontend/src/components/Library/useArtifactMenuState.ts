// The Library tree's artifact context menu state. Opening the menu of an X-window output waits (once, for a lazy import) until
// its replay rule has loaded, so "Open in tool" is judged by the same rule on the very first open as on every later one
// (#1373 left the first open on the old plan). Every other menu opens at once.

import { useCallback, useState } from "react";

import type { ArtifactNode } from "./artifactContextActions";
import { afterLibraryRule } from "./useResultOutOfDate";

export interface ArtifactMenuAt {
  x: number;
  y: number;
  node: ArtifactNode;
}

export function useArtifactMenuState(): [ArtifactMenuAt | null, (menu: ArtifactMenuAt | null) => void] {
  const [menu, set] = useState<ArtifactMenuAt | null>(null);
  const open = useCallback((next: ArtifactMenuAt | null) => {
    if (next && next.node.kind === "analysis-result") afterLibraryRule(next.node.entity, () => set(next));
    else set(next);
  }, []);
  return [menu, open];
}
