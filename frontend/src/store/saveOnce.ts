// One desktop save of a document at a time. A second Ctrl+S (or the close
// prompt's Save) while the first still runs would see the first's bytes land
// and take them for another program's change. So it joins the first, or, when
// something was edited in between, saves once that is done. Another document's
// save is its own, and so is another file of the same document: after a Save As, Ctrl+S
// must not queue behind a write of the old file.

let running: { doc: string; revision: number; done: Promise<void> } | null = null;

export function saveOnce(doc: string, revision: () => number, save: () => Promise<void>): Promise<void> {
  if (running?.doc === doc) {
    const { done } = running;
    if (running.revision === revision()) return done;
    const next = () => saveOnce(doc, revision, save);
    return done.then(next, next);
  }
  const mine = { doc, revision: revision(), done: Promise.resolve() };
  running = mine;
  mine.done = save().finally(() => {
    if (running === mine) running = null;
  });
  return mine.done;
}
