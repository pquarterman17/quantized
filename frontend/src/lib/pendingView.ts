// View gestures that have moved the plot but not recorded their step yet: a wheel or key burst waits for its idle time, a
// scroller drag for its release. Ctrl+Z settles them first, or it would undo the step BEFORE the zoom on screen.

/** One per unfinished gesture: records its step now and leaves, or answers true when it cannot end yet (a pan still held).
 *  With `drop` it leaves without recording: the graph it moved is no longer the one in front (an import landed). */
export const pendingViews = new Set<(drop?: boolean) => boolean | void>();

/** Settle (or drop) every unfinished gesture; true when one is still held. */
export const settleViews = (drop?: boolean): boolean => [...pendingViews].map((settle) => settle(drop) === true).includes(true);
