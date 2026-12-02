// Bitbucket's setting "Whitespace changes" (spec R40, D51). Bitbucket keeps it
// as the user preference `pull-request-ignore-whitespace-enabled` and reads it
// at page load; the value then stays for the page. The extension does the same:
// it reads the value once, at the first rich view, and takes a new value from
// Bitbucket's dialog when the user saves it.
import { HttpError, type Api } from "../bitbucket/api";

/** Bitbucket's key of the preference; true: Bitbucket hides whitespace changes. */
export const IGNORE_WHITESPACE_PREFERENCE = "pull-request-ignore-whitespace-enabled";

/** The value of the preference: true or "true" hides, false or "false" shows; null for another answer. */
export function parseIgnoreWhitespace(value: unknown): boolean | null {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return null;
}

export class WhitespaceSetting {
  private value: Promise<boolean> | null = null;

  constructor(
    private readonly api: Api,
    /** Warns once per key, as the app's logOnce does. */
    private readonly warn: (key: string, message: string) => void,
  ) {}

  /**
   * True while Bitbucket hides whitespace changes. The first call reads the
   * preference; later calls give the same value. Signed out, without a saved
   * preference, and on any error, whitespace changes show (Bitbucket's
   * default); only an error warns.
   */
  ignore(): Promise<boolean> {
    this.value ??= this.read();
    return this.value;
  }

  /**
   * The value that the user saved in Bitbucket's dialog. Returns true when it
   * differs from the value that the rich views used.
   */
  async save(ignore: boolean): Promise<boolean> {
    const before = this.value ? await this.value : false;
    this.value = Promise.resolve(ignore);
    return ignore !== before;
  }

  private async read(): Promise<boolean> {
    try {
      const uuid = await this.api.currentUserUuid();
      const parsed = parseIgnoreWhitespace(await this.api.userPreference(uuid, IGNORE_WHITESPACE_PREFERENCE));
      if (parsed === null) this.warn("whitespace", "could not read the setting Whitespace changes (unknown value)");
      return parsed ?? false;
    } catch (err) {
      // Signed out (401) or no saved preference (404): Bitbucket's default.
      if (err instanceof HttpError && (err.status === 401 || err.status === 404)) return false;
      this.warn("whitespace", `could not read the setting Whitespace changes (${err instanceof Error ? err.name : "error"})`);
      return false;
    }
  }
}
