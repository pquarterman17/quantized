// The switches of an Origin box page's extras (`statPageMarks`, `statXColumnBox`): hide / show the significance stars and delete them,
// and take the sheet's X-column box out or put it back. Each control shows only while the stage holds that extra. Each is ONE
// `setDist2Extra` write (one undo entry); hiding keeps the stars saved, deleting removes them.

import { Button } from "../primitives";
import { Checkbox } from "../primitives/Checkbox";
import StatRightAxisControls from "./StatRightAxisControls";
import type { StatStageState } from "./useStatStageTypes";

export default function StatPageMarksControls({ st }: { st: StatStageState }) {
  const e = st.dist2.extra;
  return (
    <>
      <StatRightAxisControls st={st} />
      {e.stars && (
        <>
          <Checkbox
            checked={!e.starsHidden}
            onChange={(v) => st.setDist2Extra({ starsHidden: v ? undefined : true })}
            title="Origin's significance marks (the stars of the imported page): drawn only over the columns they were written for"
          >
            Origin significance marks
          </Checkbox>
          <Button title="Delete the imported page's stars from this graph (undo restores them)" onClick={() => st.setDist2Extra({ stars: undefined, starsHidden: undefined })}>
            delete marks
          </Button>
        </>
      )}
      <StatXBoxToggle st={st} />
    </>
  );
}

/** Takes the sheet's X-column group out or puts it back; shown only while the plot holds one (ridgeline, half / split violin and lollipop show just this). */
export function StatXBoxToggle({ st }: { st: StatStageState }) {
  const e = st.dist2.extra;
  if (!e.xBox) return null;
  return (
    <Checkbox
      checked={!e.xBoxHidden}
      onChange={(v) => st.setDist2Extra({ xBoxHidden: v ? undefined : true })}
      title="The sheet's X column drawn as a group of its own (as an imported Origin page plots it, or chosen from the note); drawn only for that dataset and the columns it stood before"
    >
      X column box
    </Checkbox>
  );
}
