// Types of scripts/third-party.mjs, for the tests.

export interface BundledPackage {
  name: string;
  /** The license that we use when the package offers a choice. */
  license?: string;
}

export const bundledPackages: BundledPackage[];
export const embeddedCode: { name: string; license: string; in: string; text: string }[];

/** R38: the text of THIRD_PARTY_LICENSES.txt. Throws when a package offers a choice and no license is named (D49). */
export function thirdPartyLicenses(root: string, packages?: BundledPackage[]): Promise<string>;
