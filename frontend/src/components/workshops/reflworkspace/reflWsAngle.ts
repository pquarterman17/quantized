// Reflectometry workspace: when the magnetisation angle exists in a model, and
// what the server refuses about it (calc/refl_spin_model.py), said before a
// request is sent. Pure: no React, no store.
//
// The angle `L{i}.mangle` is in DEGREES from the guide field: 0 = along it
// (the collinear model, the default), 180 = against it, 90 = across it. It is
// shown, and sent, only when it can matter: a spin-flip channel is bound, or a
// layer already carries a non-zero or free angle. An ordinary fit never sees it.

import type { WsLayer, WsModel } from "../../../lib/reflWsModel";

type Spin = WsModel["data"][number]["channel"]["spin"];

/** A spin-flip channel: incident +, outgoing - (or the reverse). */
export const isFlip = (spin: Spin): boolean => spin === "+-" || spin === "-+";

const carriesAngle = (l: WsLayer): boolean =>
  l.mangle.value !== 0 || l.mangle.vary || Object.values(l.perSample).some((c) => c?.mangle && (c.mangle.value !== 0 || c.mangle.vary));

/** Whether the model offers (and sends) the angle column. */
export function showsAngle(model: WsModel): boolean {
  if (model.data.some((d) => isFlip(d.channel.spin))) return true;
  if (model.constraints.some((c) => /\bmangle\b/.test(c.target) || /\bmangle\b/.test(c.expr))) return true;
  const m = model.mixture?.domain ? model.mixture.moment : undefined;
  if (m && (m.angle.value !== 0 || m.angle.vary)) return true;
  return [...model.layers, ...(model.mixture?.layers ?? [])].some(carriesAngle);
}

/** An angle parameter row as compile produces it (the part the refusals read). */
export interface AngleRow {
  name: string;
  value: number;
  vary: boolean;
  tie: string | null;
  expr?: string;
}

/** The reasons the server would still refuse this model, in plain words (none when it would not): a flip channel with
 *  no magnetic layer, and an angle fitted without a polarised channel. Spin flip with graded layers and with two
 *  stacks is computed (calc/refl_spin_model.py), so it is not refused here. */
export function angleProblems(model: WsModel, rows: readonly AngleRow[]): string[] {
  const out: string[] = [];
  const angles = rows.filter((r) => /(^|\.)L\d+\.mangle$/.test(r.name) || r.name === "mix.moment_angle");
  const flip = model.data.some((d) => isFlip(d.channel.spin));
  const polarised = model.data.some((d) => d.channel.spin !== "none");
  if (flip && !rows.some((r) => /(^|\.)L\d+\.msld$/.test(r.name) && (r.value !== 0 || r.vary || !!r.tie || !!r.expr))) {
    out.push("A spin-flip channel needs a magnetic layer: give a layer a magnetic SLD and the angle of its magnetisation.");
  }
  if (!polarised && angles.some((r) => r.vary && !r.tie && !r.expr)) {
    out.push("The magnetisation angle can only be fitted with a polarised channel (spin ++, −−, +− or −+).");
  }
  return out;
}
