// The Library tree's artifact context menu, rendered for the state `useArtifactMenuState` holds.

import ContextMenu from "../overlays/ContextMenu";
import { buildArtifactMenu } from "./artifactContextActions";
import type { ArtifactMenuAt } from "./useArtifactMenuState";

export default function ArtifactMenuView({ menu, onClose }: { menu: ArtifactMenuAt; onClose: () => void }) {
  return <ContextMenu x={menu.x} y={menu.y} items={buildArtifactMenu(menu.node)} help={{ label: "saved items", query: "graph window" }} onClose={onClose} />;
}
