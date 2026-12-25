/** Scroll the Library by just what its pinned foot (selection bar, Trash row)
 *  covers of `row`. Nothing moves when the row is already clear of it. */
export function revealAboveFoot(row: Element): void {
  const panel = row.closest(".qzk-library");
  const foot = panel?.querySelector(".qzk-lib-foot");
  if (!panel || !foot) return;
  const covered = row.getBoundingClientRect().bottom - foot.getBoundingClientRect().top;
  if (covered > 0 && foot.getBoundingClientRect().height > 0) panel.scrollTop += covered + 2;
}
