// One desktop save of a document at a time. A second Ctrl+S (or the close
// prompt's Save) while the first still runs would see the first's bytes land
// and take them for another program's change. So it joins the first, or, when
// something was edited in between, saves once that is done. Another document's
// save is its own, and so is another file of the same document: after a Save As, Ctrl+S
// must not queue behind a write of the old file.

let running: { doc: string; revision: number; done: Promise<void> } | null = null;

/** A second Save pressed after an edit, still waiting for the first: whose document and which file. */
let waiting: { docEpoch: number; name: string } | null = null;

/** The file a waiting save of the open document (`docEpoch`) is for, else null. Its changes are not saved yet. */
export const waitingSave = (docEpoch: number): string | null => (waiting?.docEpoch === docEpoch ? waiting.name : null);

export function saveOnce(
  doc: string,
  revision: () => number,
  save: () => Promise<void>,
  queued: { docEpoch: number; name: string },
): Promise<void> {
  if (running?.doc === doc) {
    const { done } = running;
    if (running.revision === revision()) return done;
    waiting = queued;
    const next = () => {
      if (waiting === queued) waiting = null;
      return saveOnce(doc, revision, save, queued);
    };
    return done.then(next, next);
  }
  const mine = { doc, revision: revision(), done: Promise.resolve() };
  running = mine;
  mine.done = save().finally(() => {
    if (running === mine) running = null;
  });
  return mine.done;
}
