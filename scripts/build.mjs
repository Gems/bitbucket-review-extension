// Builds loadable extension folders in dist/<browser>/ and, with --zip, zip files.
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { renderPopup } from "./build-info.mjs";
import { thirdPartyLicenses } from "./third-party.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// esbuild target of each package; it must not be newer than the minimum version in manifests/<browser>.json.
const targets = { chrome: "chrome130", firefox: "firefox140", safari: "safari18" };
const browsers = Object.keys(targets);
const wantZip = process.argv.includes("--zip");
// Build number for the popup of the Safari package; scripts/safari-app.mjs sets it (spec C1, C4).
const buildNumber = process.env.BRX_BUILD || null;

const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
if (!/^\d+\.\d+\.\d+$/.test(pkg.version)) {
  throw new Error(`package.json version must be X.Y.Z for browser manifests, got ${pkg.version}`);
}

async function buildOne(browser, licenses) {
  const out = join(root, "dist", browser);
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });

  await build({
    entryPoints: [join(root, "src", "main.ts")],
    outfile: join(out, "content.js"),
    bundle: true,
    format: "iife",
    target: targets[browser],
    minify: false,
    legalComments: "eof",
    logLevel: "warning",
  });

  const manifest = JSON.parse(await readFile(join(root, "manifests", `${browser}.json`), "utf8"));
  manifest.version = pkg.version;
  await writeFile(join(out, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  await copyFile(join(root, "src", "ui", "styles.css"), join(out, "styles.css"));
  if (manifest.action?.default_popup) await writePopup(out, manifest.action.default_popup);
  const icons = [...Object.values(manifest.icons ?? {}), ...Object.values(manifest.action?.default_icon ?? {})];
  for (const icon of new Set(icons)) {
    await mkdir(dirname(join(out, icon)), { recursive: true });
    await copyFile(join(root, icon), join(out, icon));
  }
  await copyFile(join(root, "LICENSE"), join(out, "LICENSE"));
  await writeFile(join(out, "THIRD_PARTY_LICENSES.txt"), licenses);

  if (wantZip) {
    const zip = join(root, "dist", `smooth-review-for-bitbucket-${browser}-v${pkg.version}.zip`);
    await rm(zip, { force: true });
    execFileSync("zip", ["-qr", zip, "."], { cwd: out });
    console.log(`zipped ${zip}`);
  }
  const popup = manifest.action?.default_popup ? `, build ${buildNumber ?? "dev"}` : "";
  console.log(`built dist/${browser} (version ${pkg.version}${popup})`);
}

// The popup page with the version, the build number, and CHANGELOG.md (spec C4, C8).
async function writePopup(out, page) {
  const changelog = await readFile(join(root, "CHANGELOG.md"), "utf8").catch(() => {
    throw new Error("CHANGELOG.md is missing: the popup of the Safari package shows it");
  });
  await writeFile(join(out, page), renderPopup({ version: pkg.version, build: buildNumber, changelog }));
  await copyFile(join(root, "src", "popup", "popup.css"), join(out, "popup.css"));
}

const licenses = await thirdPartyLicenses(root);
for (const browser of browsers) {
  await buildOne(browser, licenses);
}
