// The worksheet's toolbar, in its place: in the window layout the fixed Action bar carries it (while this window is
// the one the bar acts on); in the classic layout, and in a desktop window of its own, it stays above the sheet.

import { useInBar } from "../../../lib/barPlacement";
import type { Dataset } from "../../../lib/types";
import InActionBar from "../../ActionBar/InActionBar";
import WorksheetBar from "../../ActionBar/WorksheetBar";
import LookButton from "./LookButton";
import type { LookSelection } from "./lookScope";
import WorksheetToolbar, { type WorksheetToolbarProps } from "./WorksheetToolbar";

export type WorksheetToolbarHostProps = Omit<WorksheetToolbarProps, "look"> & { look: { ds: Dataset; selection: LookSelection } };

export default function WorksheetToolbarHost({ look, ...props }: WorksheetToolbarHostProps) {
  const inBar = useInBar();
  if (!inBar) return <WorksheetToolbar {...props} look={<LookButton ds={look.ds} selection={look.selection} />} />;
  return (
    <InActionBar>
      <WorksheetBar {...props} look={look} />
    </InActionBar>
  );
}
