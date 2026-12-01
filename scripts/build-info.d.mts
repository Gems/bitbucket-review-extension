// Types of scripts/build-info.mjs, for the tests.

/** C1: the UTC time of `now` as YYMMDDHHmm; installed + 1 when the installed number is not lower. */
export function buildNumber(now: Date, installed: string | null): string;

/** C4, C11: "Version 0.1.0 · Build 2612011032", escaped. `build` null shows "dev". */
export function versionLine(version: string, build: string | null): string;

/** C4, C12: the change log as HTML with no script; "# Change log" becomes h2, the dates h3. */
export function renderChangelog(changelog: string): string;

/** C4: the popup page as one HTML document with no script. `build` null shows "dev". */
export function renderPopup(input: { version: string; build: string | null; changelog: string }): string;

/** C11, C12, C14: the template Main.html with the version line and the change log added. */
export function renderAppPage(template: string, input: { version: string; build: string; changelog: string }): string;

/** C13: the template Main.storyboard with the window and its views at the given size. */
export function resizeAppWindow(storyboard: string, size: { width: number; height: number }): string;
