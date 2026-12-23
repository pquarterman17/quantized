// Late-answer guard for a tool that awaits a request and then writes state about
// "the current dataset": `begin()` at the click returns `current()`, false once
// a newer run began, the tool moved to another subject (`key`: usually the
// dataset id) or it unmounted. An answer that is not current is dropped. A tool
// that stores its result under a key needs this only for its error path.
//
// Pure React: no store or API imports.

import { useCallback, useEffect, useRef } from "react";

import { useLatestRef } from "../../../lib/previewKey";

export function useLatestRun(key: string | null | undefined): () => () => boolean {
  const live = useLatestRef(key);
  const seq = useRef(0);
  useEffect(() => () => void seq.current++, []);
  return useCallback(() => {
    const id = ++seq.current;
    const asked = live.current;
    return () => seq.current === id && live.current === asked;
  }, [live]);
}
