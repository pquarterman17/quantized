// The two switches of an Origin box page's significance stars (`statPageMarks`): hide / show them, and delete them. Shown only while the
// stage holds saved stars. Each is ONE `setDist2Extra` write (one undo entry); hiding keeps the stars saved, deleting removes them.

import { Button } from "../primitives";
import { Checkbox } from "../primitives/Checkbox";
import type { StatStageState } from "./useStatStageTypes";

export default function StatPageMarksControls({ st }: { st: StatStageState }) {
  const e = st.dist2.extra;
  if (!e.stars) return null;
  return (
    <>
      <Checkbox
        checked={!e.starsHidden}
        onChange={(v) => st.setDist2Extra({ starsHidden: v ? undefined : true })}
        title="Origin's significance marks (the stars of the imported page): drawn only over the columns they were written for"
      >
        Origin stars
      </Checkbox>
      <Button title="Delete the imported page's stars from this plot (undo restores them)" onClick={() => st.setDist2Extra({ stars: undefined, starsHidden: undefined })}>
        delete stars
      </Button>
    </>
  );
}
