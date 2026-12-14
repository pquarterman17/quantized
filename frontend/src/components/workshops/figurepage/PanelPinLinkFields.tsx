// The per-panel placement and link controls of the Figure Page window, for the selected panel: pin it to a place of its own
// (the others keep their grid cells), and put it in a link group for the X and Y axis. Panels naming the same group share that
// axis range in the export, whichever way they are placed. The page-wide Link X / Link Y remain as "all panels in one group".

import { Checkbox } from "../../primitives/Checkbox";
import { Select } from "../../primitives";

/** The groups offered: one capital letter each. */
export const LINK_GROUPS = ["A", "B", "C", "D"] as const;

interface Props {
  index: number;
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

function GroupSelect({ axis, value, pageWide, onChange }: { axis: "X" | "Y"; value?: string; pageWide: boolean; onChange: (g: string | null) => void }) {
  const known = value && !(LINK_GROUPS as readonly string[]).includes(value) ? [value] : [];
  return (
    <Select
      aria-label={`Link ${axis} group`}
      disabled={pageWide}
      title={pageWide ? `The page links every panel's ${axis} axis (Link ${axis}): turn that off to use groups` : `Panels in the same group share their ${axis} axis range`}
      options={[{ value: "", label: `Link ${axis}: none` }, ...[...LINK_GROUPS, ...known].map((g) => ({ value: g, label: `Link ${axis}: group ${g}` }))]}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
    />
  );
}

export default function PanelPinLinkFields({ index, pinned, free, linkX, linkY, pageLinkX, pageLinkY, onPin, onLink }: Props) {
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
        <GroupSelect axis="X" value={linkX} pageWide={pageLinkX} onChange={(g) => onLink("x", g)} />
        <GroupSelect axis="Y" value={linkY} pageWide={pageLinkY} onChange={(g) => onLink("y", g)} />
      </div>
    </>
  );
}
