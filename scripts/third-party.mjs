// The file THIRD_PARTY_LICENSES.txt of each package: the license of each piece of third-party code in the bundle (spec R38, D49).
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// The npm packages in the bundle. `license` is the license that we use when the package offers a choice.
export const bundledPackages = [{ name: "marked" }, { name: "dompurify", license: "Apache-2.0" }, { name: "diff" }];

// Code that a package bundles in its own files, with a notice comment, but not as an npm package.
// `text` is the license file in scripts/licenses/.
export const embeddedCode = [
  { name: "regenerator-runtime", license: "MIT", in: "dompurify", text: "regenerator-runtime.txt" },
];

const separator = "\n----------------------------------------------------------------------\n\n";

export async function thirdPartyLicenses(root, packages = bundledPackages) {
  const versions = new Map();
  const parts = [];
  for (const { name, license } of packages) {
    const dir = join(root, "node_modules", name);
    const meta = JSON.parse(await readFile(join(dir, "package.json"), "utf8"));
    if (/ OR /.test(meta.license) && !license) {
      throw new Error(`${name} offers the licenses ${meta.license}: name the one that we use (spec D49)`);
    }
    if (license && !meta.license.split(/[ ()]+/).includes(license)) {
      throw new Error(`${name} does not offer the license ${license}, only ${meta.license} (spec D49)`);
    }
    const text = await readFile(join(dir, "LICENSE"), "utf8");
    versions.set(name, meta.version);
    const terms = license ? `${meta.license}, used under ${license}` : meta.license;
    parts.push(`${name} ${meta.version} (${terms})\n\n${text.trim()}\n`);
  }
  for (const code of embeddedCode) {
    if (!versions.has(code.in)) continue;
    const text = await readFile(join(root, "scripts", "licenses", code.text), "utf8");
    parts.push(`${code.name} (${code.license}), part of ${code.in} ${versions.get(code.in)}\n\n${text.trim()}\n`);
  }
  return parts.join(separator);
}
