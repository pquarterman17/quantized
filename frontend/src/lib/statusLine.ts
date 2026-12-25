// What the status bar needs to know about a message beyond its words. In the
// eager bundle (components/shell/StatusBar.tsx), so it stays this small.

/** What the status line says while a file's drive or share is being asked. It
 *  does not fade: whoever put it up takes it down (lib/slowStatus.ts). */
export const CHECKING_DRIVE = "Checking the drive…";

let noted: { message: string; path: string } | null = null;

/** The full path behind `message`, which names only the file. Say it before the
 *  message is set: the status bar reads it as it draws. */
export function noteStatusPath(message: string, path: string): void {
  noted = { message, path };
}

/** The status line's tooltip. */
export function statusTitle(message: string): string {
  return noted?.message === message ? `${message}\n${noted.path}` : message;
}
