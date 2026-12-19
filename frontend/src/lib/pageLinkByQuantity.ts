// Figure Page "Link X" / "Link Y": the page-wide link shares one axis range between panels, which collapses a Q panel
// and a temperature panel into vertical lines. This turns the page-wide flag into per-panel link groups (the wire
// format's own `link_x` / `link_y` letters) so only panels whose axis shows the same quantity in the same unit and
// scale share a range, and says which panels were left out. A page whose panels all agree is returned UNCHANGED
// (same reference, page-wide flag intact), so it renders exactly as it always did. A per-panel group the user chose
// is only ever read when the page-wide flag is off, and this never touches that case.

import type { FigureSpec } from "./api/figures";
import type { FigurePageSpec, PagePanelSpec } from "./api/figurePage";

type Axis = "x" | "y";

/** A unit with the spelling differences removed (1/Å = Å⁻¹ = ang^-1, ° = deg, µ = u). */
export function normalizeUnit(raw: string): string {
  let u = raw.trim().toLowerCase().replace(/\s+/g, "");
  u = u.replace(/⁻¹/g, "^-1").replace(/µ|μ/g, "u").replace(/°|degrees?/g, "deg").replace(/å|ångström|angstroms?/g, "ang");
  const inverse = /^1\/(.+)$/.exec(u);
  return inverse ? `${inverse[1]}^-1` : u;
}

interface ChannelId { label: string; unit: string }

function channelOf(f: FigureSpec, index: number | string | undefined, axis: Axis): ChannelId | null {
  const d = f.dataset;
  if (!d) return null;
  if (axis === "x" && (index === undefined || index === null || index === -1)) {
    const m = d.metadata ?? {};
    return { label: String(m["x_column_long"] || m["x_column_name"] || ""), unit: String(m["x_column_unit"] ?? "") };
  }
  const i = typeof index === "string" ? d.labels.indexOf(index) : Number(index);
  if (!Number.isInteger(i) || i < 0 || i >= d.labels.length) return null;
  return { label: d.labels[i] ?? "", unit: d.units[i] ?? "" };
}

/** What this panel's axis shows, as a comparable key; null when it cannot be told (a block, a statistics panel, a
 *  faceted or mixed-unit panel, an unnamed axis), which never links. */
function axisKey(panel: PagePanelSpec, axis: Axis): string | null {
  if (panel.block || panel.stat) return null;
  const f = panel.figure;
  if (!f?.dataset || f.facets) return null;
  let ids: (ChannelId | null)[];
  if (axis === "x") {
    ids = [channelOf(f, f.x_key, "x")];
  } else {
    const onRight = new Set((f.y2_keys ?? []).map(String));
    const keys = (f.y_keys ?? []).filter((k) => !onRight.has(String(k)));
    if (keys.length === 0 || f.y_axes?.length) return null;
    ids = keys.map((k) => channelOf(f, k, "y"));
  }
  if (ids.some((c) => c === null)) return null;
  const units = new Set(ids.map((c) => normalizeUnit(c!.unit)));
  const scale = (axis === "x" ? f.x_scale : f.y_scale) ?? "linear";
  if (units.size !== 1) return null;
  const unit = [...units][0];
  if (unit) return `${unit}|${scale}`;
  // No unit: only an identical name is the same quantity
  const names = new Set(ids.map((c) => c!.label.trim().toLowerCase()));
  const only = names.size === 1 ? [...names][0] : "";
  return only ? `name:${only}|${scale}` : null;
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export interface LinkOutcome {
  spec: FigurePageSpec;
  /** One sentence per axis that left panels out; empty when every panel agrees (or the link is off). */
  notes: string[];
}

function describe(panel: PagePanelSpec, axis: Axis): string {
  const f = panel.figure;
  const first = axis === "x" ? f.x_key : (f.y_keys ?? [])[0];
  const id = f?.dataset ? channelOf(f, first, axis) : null;
  if (!id) return "no axis to compare";
  return `${id.label || "unnamed"} (${id.unit || "no unit"})`;
}

export function withLinksByQuantity(spec: FigurePageSpec): LinkOutcome {
  let out = spec;
  const notes: string[] = [];
  for (const axis of ["x", "y"] as const) {
    const flag = axis === "x" ? "link_x" : "link_y";
    if (!spec[flag]) continue;
    const keys = spec.panels.map((p) => axisKey(p, axis));
    // Every panel agrees (a lone panel has nothing to link): untouched, as before
    // (A page where no panel's axis can be read has nothing to compare: it links as before.)
    if (spec.panels.length < 2 || keys.every((k) => k === null) || (keys[0] !== null && keys.every((k) => k === keys[0]))) continue;
    const letters = new Map<string, string>();
    const members = new Map<string, number>();
    keys.forEach((k) => k !== null && members.set(k, (members.get(k) ?? 0) + 1));
    const left: number[] = [];
    const panels = out.panels.map((p, i) => {
      const k = keys[i];
      const { [flag]: _dropped, ...rest } = p;
      void _dropped;
      if (k === null || (members.get(k) ?? 0) < 2) {
        left.push(i);
        return rest as PagePanelSpec;
      }
      if (!letters.has(k)) letters.set(k, LETTERS[letters.size % 26]);
      return { ...rest, [flag]: letters.get(k) } as PagePanelSpec;
    });
    out = { ...out, [flag]: false, panels };
    const which = left.map((i) => `${i + 1} (${describe(spec.panels[i], axis)})`).join(", ");
    notes.push(
      letters.size === 0
        ? `Link ${axis.toUpperCase()}: no two panels show the same quantity in the same unit, so none are linked.`
        : `Link ${axis.toUpperCase()} left out panel${left.length === 1 ? "" : "s"} ${which}: not the same quantity, unit or scale as another panel.`,
    );
  }
  return { spec: out, notes };
}
