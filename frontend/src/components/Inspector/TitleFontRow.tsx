// The plot title's font row of the Titles card (lazy: the card only mounts it when opened). Writes at once, one undo
// step per change, through store/textFonts.ts.

import { setTextFont } from "../../store/textFonts";
import { useApp } from "../../store/useApp";
import FontFields from "../overlays/figuredialogs/FontFields";
import TitleLookRow from "./TitleLookRow";

export default function TitleFontRow() {
  const titleFont = useApp((s) => s.titleFont);
  return (
    <div style={{ marginTop: 6 }}>
      <FontFields name="Title" font={titleFont} onChange={(patch) => setTextFont("title", patch)} />
      <TitleLookRow />
    </div>
  );
}
