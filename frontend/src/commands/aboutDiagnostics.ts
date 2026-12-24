// The About dialog's "Copy diagnostics": the same body as the Help menu's.

import { useApp } from "../store/useApp";
import { copyDiagnostics } from "./copyDiagnostics";

export const copyAboutDiagnostics = (): Promise<void> => copyDiagnostics(useApp.getState);
