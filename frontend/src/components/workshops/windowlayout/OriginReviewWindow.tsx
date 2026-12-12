// The Origin migration review as a layout window (WORKBENCH gap audit 2.3). The EXISTING review
// (workshops/originmigration/OriginMigrationCockpit) in the `origin-review` tool window, so it docks or
// floats beside the data and figures like any analysis tool. Its issue state and resolution actions
// are the cockpit's own; this only gives it a window and remembers its selection (store/originReviewWindow).
// Mounted by the layout host only while a review is open; the review itself loads lazily.

import type { ComponentProps } from "react";

import { lazyRegion } from "../../../lib/lazyRegion";
import { closeOriginReview, ORIGIN_REVIEW_TOOL, rememberOriginReview, useOriginReview } from "../../../store/originReviewWindow";
import LayoutToolWindow from "./LayoutToolWindow";
import type Cockpit from "../originmigration/OriginMigrationCockpit";

// The existing review, loaded when a review is first opened. It comes through the Technique workspace's chunk, which
// already holds it: a chunk of its own would cost the eager entry its preload-list entry (bundle-size budget).
const OriginMigrationCockpit = lazyRegion<ComponentProps<typeof Cockpit>>(() => import("../techniqueworkspace/TechniqueWorkspace").then((m) => ({ default: m.OriginReviewCockpit })), "Origin import review");

// This component is rendered BY the layout host, so the tool is always hosted and its classic floating frame is
// never drawn; passing the layout window directly (not overlays/ToolWindow) keeps the classic frame's chunks out of
// the layout host's preload list (and the eager entry's dependency table, which is at its byte budget).
const NoFrame = () => null;

export default function OriginReviewWindow() {
  const review = useOriginReview();
  if (!review.open) return null;
  return (
    <LayoutToolWindow Frame={NoFrame} id={ORIGIN_REVIEW_TOOL} title="Origin import review" width={560} onClose={closeOriginReview}>
      <OriginMigrationCockpit
        // A request for another project retargets the window; the same project is the same review.
        key={review.fidelityId ?? "first"}
        hosted
        initialFidelityId={review.fidelityId}
        initialIssueGroupId={review.issueGroupId}
        onSelectionChange={rememberOriginReview}
        onClose={closeOriginReview}
      />
    </LayoutToolWindow>
  );
}
