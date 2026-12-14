// The block half of a Figure Page slot (docs/mixed_content_page.md): how a persisted panel's `block` becomes the slot's
// source, and how a slot's block becomes the printed panel. Kept apart from useFigurePage.ts / usePageLifecycle.ts, both
// near their size habit. Reached only from the (lazy) Figure Page workshop.

import type { PagePanelSpec } from "./api";
import type { PageSlot, PanelSource } from "./figurepageActions";
import { blockPanelSpec, sanitizePageBlock } from "./pageBlock";

/** A reopened panel's block as the slot's source. A block that does not validate keeps its place as a named, missing source:
 *  the slot says so and Export refuses, never printing something else (the dangling-figure rule). */
export function blockSource(block: Record<string, unknown> | undefined): PanelSource | null {
  if (!block) return null;
  const b = sanitizePageBlock(block);
  return { kind: "block", id: b?.id ?? "invalid-block", name: b?.name ?? "unreadable block" };
}

/** The slot's block, validated; null when it has none or fails (a "block" slot then reads missing). */
export const slotBlock = (slot: PageSlot) => (slot.source?.kind === "block" ? sanitizePageBlock(slot.block) : null);

/** The page-route panel of a block slot, or null when its block is unreadable. */
export function blockSlotPanel(slot: PageSlot): Pick<PagePanelSpec, "figure" | "block" | "caption"> | null {
  const b = slotBlock(slot);
  return b ? blockPanelSpec(b) : null;
}
