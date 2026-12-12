// The Origin migration review as a window of the window layout (WORKBENCH gap audit 2.3).
// Session state only: it never enters the .dwk (like the review's own view in
// lib/workflowWorkspace) and is not an undo step. Lazy, the layout host's side.
//
// ONE window (the `origin-review` tool window) serves every imported project: a request for
// the project it already shows raises it as it is, a request for another project retargets it.
// What the user was looking at (the project and the source-issue group) is remembered while
// the window is closed, so "Review import" in the Library resumes where they left off.

import { useSyncExternalStore } from "react";

/** The review's tool-window id: an entry of lib/windowLayout/toolCatalog LAYOUT_TOOLS (kept out of that eager module). */
export const ORIGIN_REVIEW_TOOL = "origin-review";

export interface OriginReviewState {
  /** The window is mounted (and shown in the layout). */
  open: boolean;
  /** The project the review shows: a request's, else the one last reviewed. Undefined = the first. */
  fidelityId?: string;
  /** The source-issue group selected inside it, or null. */
  issueGroupId: string | null;
}

const CLOSED: OriginReviewState = { open: false, issueGroupId: null };
let state: OriginReviewState = CLOSED;
const listeners = new Set<() => void>();

function set(next: OriginReviewState): void {
  if (next.open === state.open && next.fidelityId === state.fidelityId && next.issueGroupId === state.issueGroupId) return;
  state = next;
  listeners.forEach((l) => l());
}

export const originReview = (): OriginReviewState => state;

/** Open the review (or retarget it) on `fidelityId`; whether it was already open is returned. */
export function showOriginReview(fidelityId?: string): { existed: boolean } {
  const existed = state.open;
  const same = fidelityId === undefined || fidelityId === state.fidelityId;
  set({ open: true, fidelityId: fidelityId ?? state.fidelityId, issueGroupId: same ? state.issueGroupId : null });
  return { existed };
}

/** The cockpit changed its selection: remember it for a resume. */
export function rememberOriginReview(fidelityId: string, issueGroupId: string | null): void {
  set({ ...state, fidelityId, issueGroupId: fidelityId === state.fidelityId ? issueGroupId : null });
}

export function closeOriginReview(): void {
  set({ ...state, open: false });
}

const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
export function useOriginReview(): OriginReviewState {
  return useSyncExternalStore(subscribe, originReview, originReview);
}

/** Tests only. */
export function resetOriginReviewForTests(): void {
  set(CLOSED);
}
