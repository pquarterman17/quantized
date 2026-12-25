// The question when a desktop window is closed with unsaved work or with a job
// still running (lib/closeGuard.ts). A lazy chunk with its own root, mounted
// only while the question is up. Not in a DialogSurface: the shell brings the
// MAIN window forward to ask, so the question belongs there even when a
// pop-out was focused last.

import { useEffect, useId, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

import { jobsLine, runningJobs, type RunningJob } from "../../lib/closeJobs";
import { useEscapeSurface } from "../../lib/escapeStack";
import { Button } from "../primitives";
import { useDialogFocus } from "./useDialogFocus";

export type CloseChoice = "save" | "discard" | "cancel";

export interface CloseQuestion {
  /** There is unsaved work to ask about. */
  unsaved: boolean;
  name: string | null;
  /** The unfinished jobs when asked; null when they could not be checked. */
  jobs: RunningJob[] | null;
}

const JOBS_POLL_MS = 1_000;

/** The jobs line, kept true while the question is up. */
function useJobsLine(first: RunningJob[] | null): string {
  const [jobs, setJobs] = useState(first);
  const seen = useRef(first === null || first.length > 0);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      timer = setTimeout(() => {
        void runningJobs().then((now) => {
          if (!live) return;
          if (now === null || now.length > 0) seen.current = true;
          setJobs(now);
          look();
        });
      }, JOBS_POLL_MS);
    };
    look();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);
  return jobsLine(jobs) || (seen.current ? "The job has finished." : "");
}

export function UnsavedCloseDialog({ unsaved, name, jobs, onChoose }: CloseQuestion & { onChoose: (c: CloseChoice) => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const messageId = useId();
  const line = useJobsLine(jobs);
  const stops = line.includes("Closing stops");
  useDialogFocus(ref, true);
  useEscapeSurface("modal", () => (onChoose("cancel"), true));
  return (
    <div className="qz-overlay-backdrop" onMouseDown={() => onChoose("cancel")}>
      <div
        className="qzk-glass qz-dialog"
        role="alertdialog"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        ref={ref}
        tabIndex={-1}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 id={titleId}>{unsaved ? `Save changes to ${name ?? "this workspace"}?` : "Close Quantized?"}</h2>
        <div id={messageId}>
          {unsaved && <p>There are changes that have not been saved to a file.</p>}
          {line && <p aria-live="polite">{line}</p>}
        </div>
        <div className="qz-btn-row">
          {unsaved ? (
            <>
              <Button onClick={() => onChoose("discard")}>Don&apos;t save</Button>
              <Button onClick={() => onChoose("cancel")}>Cancel</Button>
              <Button variant="primary" data-close-save autoFocus onClick={() => onChoose("save")}>
                Save
              </Button>
            </>
          ) : (
            <>
              <Button onClick={() => onChoose("discard")}>{stops ? "Close anyway" : "Close"}</Button>
              <Button variant="primary" data-close-save autoFocus onClick={() => onChoose("cancel")}>
                Keep open
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Show the question. `focus` brings the keyboard back to it. */
export function openUnsavedCloseDialog(question: CloseQuestion): { choice: Promise<CloseChoice>; focus: () => void } {
  const host = document.body.appendChild(document.createElement("div")); // own-document: main-only (the shell guards the main window)
  const root = createRoot(host);
  const choice = new Promise<CloseChoice>((resolve) => {
    const choose = (c: CloseChoice) => {
      root.unmount();
      host.remove();
      resolve(c);
    };
    root.render(<UnsavedCloseDialog {...question} onChoose={choose} />);
  });
  return { choice, focus: () => host.querySelector<HTMLElement>("[data-close-save]")?.focus() };
}
