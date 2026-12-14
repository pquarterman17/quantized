// The per-panel placement and link controls of the Figure Page window, for the selected panel: pin it to a place of its own
// (the others keep their grid cells), and put it in a link group for the X and Y axis. Panels naming the same group share that
// axis range in the export, whichever way they are placed. The page-wide Link X / Link Y remain as "all panels in one group".

import { Checkbox } from "../../primitives/Checkbox";
import { Select } from "../../primitives";

/** The format takes one capital letter A to Z per group. */
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** The groups offered: one letter per panel on the page (a group needs no more members than that), A to Z at most. A group the
 *  panel already names is always listed, whatever the count. */
export function linkGroups(panels: number): string[] {
  return ALPHABET.slice(0, Math.max(1, Math.min(26, panels))).split("");
}

interface Props {
  index: number;
  /** How many panels the page holds: that many link groups are offered. */
  panels: number;
  pinned: boolean;
  /** The page is free: every panel is pinned, so the choice is shown and cannot change. */
  free: boolean;
  linkX?: string;
  linkY?: string;
  /** The page-wide Link X / Link Y: one group of every panel, which the per-panel groups then do not change. */
  pageLinkX: boolean;
  pageLinkY: boolean;
  onPin: (on: boolean) => string | null;
  onLink: (axis: "x" | "y", group: string | null) => void;
}

function GroupSelect({ axis, value, panels, pageWide, onChange }: { axis: "X" | "Y"; value?: string; panels: number; pageWide: boolean; onChange: (g: string | null) => void }) {
  const groups = linkGroups(panels);
  const known = value && !groups.includes(value) ? [value] : [];
  return (
    <Select
      aria-label={`Link ${axis} group`}
      disabled={pageWide}
      title={pageWide ? `The page links every panel's ${axis} axis (Link ${axis}): turn that off to use groups` : `Panels in the same group share their ${axis} axis range`}
      options={[{ value: "", label: `Link ${axis}: none` }, ...[...groups, ...known].map((g) => ({ value: g, label: `Link ${axis}: group ${g}` }))]}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
    />
  );
}

export default function PanelPinLinkFields({ index, panels, pinned, free, linkX, linkY, pageLinkX, pageLinkY, onPin, onLink }: Props) {
  return (
    <>
      <Checkbox
        checked={pinned}
        disabled={free}
        ariaLabel={`Pin panel ${index + 1} free`}
        onChange={(on) => onPin(on)}
        title={free ? "Every panel is pinned on a free page" : "Stand this panel at a place of its own on the page; the others keep their grid cells. Un-pinning returns it to its cell"}
      >
        Pin free
      </Checkbox>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <GroupSelect axis="X" panels={panels} value={linkX} pageWide={pageLinkX} onChange={(g) => onLink("x", g)} />
        <GroupSelect axis="Y" panels={panels} value={linkY} pageWide={pageLinkY} onChange={(g) => onLink("y", g)} />
      </div>
    </>
  );
}
