// The text of a worksheet column header's role badge and tooltip, split from GridHeader.tsx under the component ceiling.

import { DESIGNATION_BADGE } from "../../../lib/originTextColumns";
import { channelLetter } from "../../../lib/formula";
import type { ColumnMeta, OriginDesignation } from "../../../lib/columnmeta";
import type { ChannelRole } from "../../../lib/types";

/** True short-name-aware role badge for one value channel: computed columns
 *  always show "ƒx"; a user's "Set As" designation wins next (it also wrote
 *  the matching channelRole, so badge and role agree); then an explicit
 *  channelRole (label/ignore) (a stronger, user-set signal); otherwise an
 *  Origin designation badge
 *  stands in for the bare formula-engine letter when one is decoded (item 4
 *  — the letter can disagree with Origin's own short name once an early
 *  column is consumed as X); plain data falls back to the letter, unchanged
 *  from before item 4. */
export function roleText(
  col: number,
  computed: boolean,
  role: ChannelRole | undefined,
  meta: ColumnMeta | undefined,
  userSet?: OriginDesignation,
  short?: string,
): string {
  if (computed) return "ƒx";
  if (userSet) return DESIGNATION_BADGE[userSet];
  if (role) return role;
  if (meta?.designation) return DESIGNATION_BADGE[meta.designation];
  return short ?? channelLetter(col); // the short name stands for the letter, which stays valid in formulas (the tooltip says both)
}

export function headerTitle(
  col: number,
  computed: boolean,
  role: ChannelRole | undefined,
  meta: ColumnMeta | undefined,
  short?: string,
): string {
  const shown = short ? `${short} (${channelLetter(col)})` : channelLetter(col); // both names work in a formula
  const base = computed
    ? `${shown} — computed column`
    : role
      ? `${shown} — ${role} column`
      : shown;
  return meta?.comment ? `${base}\n${meta.comment}` : base;
}
