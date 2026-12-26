// `workspaceCodecOrReport`: Save and Save As, whose module is lazy (bundle diet).

import { toast } from "../store/toasts";
import { workspaceCodec } from "./workspaceCodecLazy";

type WorkspaceCodec = typeof import("./workspace");

/** `workspaceCodec()` for a caller whose failure channel is "status line +
 *  danger toast, then bail" (Save and Save As, `store/workspaceIO.ts`):
 *  resolves null after reporting a load failure, nothing written. */
export async function workspaceCodecOrReport(
  what: string,
  setStatus: (msg: string) => void,
): Promise<WorkspaceCodec | null> {
  try {
    return await workspaceCodec();
  } catch (e: unknown) {
    const msg = `${what} failed — couldn't load the project file codec: ${e instanceof Error ? e.message : "error"}`;
    setStatus(msg);
    toast(msg, "danger");
    return null;
  }
}
