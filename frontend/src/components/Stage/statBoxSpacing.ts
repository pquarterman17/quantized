// The spacing of a box plot's boxes (plan item 53, S6-S8): the gap between groups, and the pitch inside a group where sub-groups exist, laid
// over the slots of a draw as box positions and an axis span (`AxisSlot.x`, `.span`). Pure; runs after `withLiveText` (the page's own pitch)
// and before the significance marks, so brackets, letters, the page's stars and the notes all read the boxes where they stand.

import { lookOf, ALL_GROUPS, BOX_DEFAULTS } from "../../lib/boxLook";
import { layoutBoxes } from "../../lib/boxSpacing";
import type { AxisSlot } from "../../lib/groupAxis";
import type { Dist2Extra } from "../../lib/statDist2Extra";
import type { ResolvedStatMarks } from "../../lib/statMarks";
import { nestedTiers } from "../../lib/statMarks";
import type { DataStruct } from "../../lib/types";
import { withLiveText } from "./statLiveText";
import type { PageMarks } from "./statPageMarks";
import type { StatDrawData } from "./statRender";
import type { LevelAxes } from "./statStageLevels";

/** The sub-group id of every slot: an Origin page's comment, else the outer level of a nested axis, else null (no sub-groups). */
export function slotGroupIds(slots: readonly AxisSlot[], nestLabel: string | null | undefined): string[] | null {
  if (slots.length && slots.every((s) => s.run !== undefined && s.run !== "")) return slots.map((s) => s.run as string);
  const tiers = nestedTiers(slots.map((s) => s.label), nestLabel);
  return tiers ? tiers.pairs.map((p) => p[0]) : null;
}

/** The draw with the user's gap (and pitch) applied: its slots carry the new x and span. A draw with no gap set, or without a box axis, is returned as it is. */
export function withBoxSpacing(draw: StatDrawData | null, marks: ResolvedStatMarks | null | undefined, extra: Pick<Dist2Extra, "groupPitch"> | undefined): StatDrawData | null {
  if (!draw || draw.mode !== "box" || !draw.slots?.length) return draw;
  const looks = marks?.boxLooks;
  const gapPct = looks?.[ALL_GROUPS]?.gap;
  const ids = slotGroupIds(draw.slots, draw.nestLabel);
  const pitch = extra?.groupPitch;
  const nestedPitch = pitch !== undefined && ids !== null && draw.slots.every((s) => s.run === undefined);
  if (gapPct === undefined && !nestedPitch) return draw;
  const labels = draw.boxes.map((b) => b.label);
  const w = Math.max(...labels.map((l) => (lookOf(looks, l)?.width ?? BOX_DEFAULTS.width) / 100)); // the widest box
  const gap = gapPct === undefined ? Math.max(0, 1 - w) : gapPct / 100;
  const layout = layoutBoxes(ids ?? draw.slots.map(() => ""), w, gap, pitch ?? 1);
  if (!layout) return draw;
  // an Origin page's stars and brackets are measured on its own even axis: they are not drawn on a wider one, and the notice says so
  const pm = (draw as { pageMarks?: PageMarks }).pageMarks;
  const pageMarks = pm && (pm.stars.length || pm.brackets.length) ? { ...pm, stars: [], brackets: [], note: "The page's significance marks are not drawn while a gap between groups is set" } : pm;
  return { ...draw, slots: draw.slots.map((s, i) => ({ ...s, x: layout.xs[i], span: layout.span })), ...(pageMarks ? { pageMarks } : {}) };
}

export { useLegendObjects } from "./statLegendObjects"; // the stage stamps the plot's notes and shapes after the layout (the legend's place avoids them)

/** `withLiveText`, then the spacing: one call for the stage hook. */
export function withLiveLayout(
  draw: StatDrawData | null, data: DataStruct | null | undefined, axes: LevelAxes | null, extra: Dist2Extra | undefined, dsId: string | undefined, marks: ResolvedStatMarks | null | undefined,
): StatDrawData | null {
  return withBoxSpacing(withLiveText(draw, data, axes, extra, dsId), marks, extra);
}
