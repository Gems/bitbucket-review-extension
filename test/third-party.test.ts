// @vitest-environment node
// esbuild's API does not run in jsdom.
import { join } from "node:path";
import { build } from "esbuild";
import { beforeAll, describe, expect, it } from "vitest";
import { bundledPackages, thirdPartyLicenses } from "../scripts/third-party.mjs";

const root = process.cwd();
let code = "";
let inputs: string[] = [];
let licenses = "";

/** The first line of each entry of THIRD_PARTY_LICENSES.txt. */
const entryHeads = (text: string): string[] => text.split(/\n-{70}\n\n/).map((part) => part.split("\n")[0] ?? "");

beforeAll(async () => {
  const result = await build({
    entryPoints: [join(root, "src", "main.ts")],
    bundle: true,
    format: "iife",
    write: false,
    metafile: true,
    legalComments: "eof",
    logLevel: "silent",
  });
  code = result.outputFiles[0]?.text ?? "";
  inputs = Object.keys(result.metafile.inputs);
  licenses = await thirdPartyLicenses(root);
});

describe("THIRD_PARTY_LICENSES.txt (R38, D49)", () => {
  it("lists each npm package of the bundle", () => {
    const packages = new Set(
      inputs
        .filter((path) => path.startsWith("node_modules/"))
        .map((path) => {
          const [scope, name] = path.split("/").slice(1);
          return scope?.startsWith("@") ? `${scope}/${name}` : scope;
        }),
    );
    expect([...packages].sort()).toEqual(bundledPackages.map((p) => p.name).sort());
  });

  it("has an entry for each notice comment in the bundle, also for code inside a package (R38)", () => {
    const block = code.slice(code.indexOf("Bundled license information:"));
    const names = [...block.matchAll(/^\s+(?:\(\*|\/\/)!?\s*(?:@license|@preserve)?\s*([^\s|]+)/gm)].map((m) => m[1]);
    expect(names).toContain("regenerator-runtime");
    const heads = entryHeads(licenses).map((head) => head.toLowerCase());
    for (const name of names) {
      expect(heads.some((head) => head.startsWith(`${name?.toLowerCase()} `))).toBe(true);
    }
  });

  it("has the MIT text of regenerator-runtime, part of dompurify (R38)", () => {
    const entry = licenses.split(/\n-{70}\n\n/).find((part) => part.startsWith("regenerator-runtime "));
    expect(entry).toMatch(/^regenerator-runtime \(MIT\), part of dompurify \d+\.\d+\.\d+\n/);
    expect(entry).toContain("Copyright (c) 2014-present, Facebook, Inc.");
    expect(entry).toContain("The above copyright notice and this permission notice shall be");
  });

  it("names the license that we use for dompurify, with its text (D49)", () => {
    const entry = licenses.split(/\n-{70}\n\n/).find((part) => part.startsWith("dompurify "));
    expect(entry).toMatch(/^dompurify \S+ \(\(MPL-2\.0 OR Apache-2\.0\), used under Apache-2\.0\)\n/);
    expect(entry).toContain("Apache License\n                           Version 2.0");
  });

  it("fails for a package with a choice of licenses when no license is named (D49)", async () => {
    await expect(thirdPartyLicenses(root, [{ name: "dompurify" }])).rejects.toThrow(/name the one that we use/);
    await expect(thirdPartyLicenses(root, [{ name: "dompurify", license: "MIT" }])).rejects.toThrow(/does not offer/);
  });
});
