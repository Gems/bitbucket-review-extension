// Builds dist/chrome and packs it into a CRX file signed with the Chrome Web Store upload key
// (docs/chrome-web-store-release/spec.md W10, WD7, WI1, WI3). Run it with `npm run package:crx`.
//   BRX_CHROME_KEY  the private key (PEM), default ~/.config/smooth-review-for-bitbucket/chrome-web-store-key.pem
//   CHROME          the Chrome executable, default /Applications/Google Chrome.app/Contents/MacOS/Google Chrome
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, open, readFile, rename, rm } from "node:fs/promises";
import { Buffer } from "node:buffer";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const key =
  process.env.BRX_CHROME_KEY ?? join(homedir(), ".config", "smooth-review-for-bitbucket", "chrome-web-store-key.pem");
const chrome = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const source = join(root, "dist", "chrome");
const packed = join(root, "dist", "chrome.crx");
const target = join(root, "dist", `smooth-review-for-bitbucket-chrome-v${pkg.version}.crx`);

function fail(message) {
  console.error(`pack-crx: ${message}`);
  process.exit(1);
}

// WI1: the uploaded package comes from committed code.
const changes = execFileSync("git", ["status", "--porcelain"], { cwd: root, encoding: "utf8" }).trim();
if (changes) fail(`the code checkout has uncommitted changes; commit them first:\n${changes}`);
if (!existsSync(key)) fail(`no private key at ${key}; create it as the release procedure says, or set BRX_CHROME_KEY`);
if (!existsSync(chrome)) fail(`no Chrome at ${chrome}; install Google Chrome, or set CHROME`);

execFileSync("node", [join(root, "scripts", "build.mjs")], { cwd: root, stdio: "inherit" });
await rm(packed, { force: true });
await rm(target, { force: true });

// A separate profile keeps the command out of a Chrome that already runs.
const profile = await mkdtemp(join(tmpdir(), "brx-pack-crx-"));
try {
  execFileSync(
    chrome,
    [`--pack-extension=${source}`, `--pack-extension-key=${key}`, "--no-message-box", `--user-data-dir=${profile}`],
    { stdio: "inherit" },
  );
} catch (error) {
  await rm(packed, { force: true });
  fail(`Chrome could not pack the extension: ${error.message}`);
} finally {
  await rm(profile, { recursive: true, force: true });
}

// A CRX3 file starts with the magic "Cr24" and the format version 3 (little-endian).
if (!existsSync(packed)) fail(`Chrome wrote no ${packed}`);
const header = Buffer.alloc(8);
const file = await open(packed);
await file.read(header, 0, 8, 0);
await file.close();
if (header.toString("latin1", 0, 4) !== "Cr24" || header.readUInt32LE(4) !== 3) {
  await rm(packed, { force: true });
  fail(`${packed} is not a CRX3 file`);
}
await rename(packed, target);
console.log(`packed ${target}`);
