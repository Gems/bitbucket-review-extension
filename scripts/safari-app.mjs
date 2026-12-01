// Builds the extension, wraps dist/safari in an unsigned (ad-hoc signed) macOS app with Xcode, and
// installs it in ~/Applications with a new build number (docs/safari-build-changelog/spec.md).
// Run it with `npm run safari:app`. Safari runs the extension only while "Allow unsigned extensions" is on.
import { execFileSync } from "node:child_process";
import { appendFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildNumber, renderAppPage, resizeAppWindow } from "./build-info.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const appName = "Markdown Review for Bitbucket";
// The packager derives the app's bundle identifier from the app name. With any other value, the
// extension identifier is not prefixed with the app identifier, and the build fails.
const bundleId = "local.Markdown-Review-for-Bitbucket";
const projectDir = join(root, "dist", "safari-xcode");
const app = join(projectDir, "build", "Build", "Products", "Release", `${appName}.app`);
const installed = join(homedir(), "Applications", `${appName}.app`);
const lsregister =
  "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister";

const env = { ...process.env };
if (!env.DEVELOPER_DIR) {
  const active = execFileSync("xcode-select", ["-p"], { encoding: "utf8" }).trim();
  if (active.endsWith("CommandLineTools")) env.DEVELOPER_DIR = "/Applications/Xcode.app/Contents/Developer";
}
const run = (cmd, args) => execFileSync(cmd, args, { env, stdio: "inherit" });

const appPlist = (bundle) => join(bundle, "Contents", "Info.plist");
const extensionPlist = (bundle) =>
  join(bundle, "Contents", "PlugIns", `${appName} Extension.appex`, "Contents", "Info.plist");
/** CFBundleVersion of an Info.plist file, or null when the file or the key is missing. */
function bundleVersion(plist) {
  try {
    const out = execFileSync("plutil", ["-extract", "CFBundleVersion", "raw", "-o", "-", plist], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return out.trim();
  } catch {
    return null;
  }
}

// The new build number is larger than the number of the installed app (C1). The build puts it into the popup.
const build = buildNumber(new Date(), bundleVersion(appPlist(installed)));
env.BRX_BUILD = build;
run(process.execPath, [join(root, "scripts", "build.mjs")]);

await rm(projectDir, { recursive: true, force: true });
run("xcrun", [
  "safari-web-extension-packager",
  join(root, "dist", "safari"),
  "--project-location", projectDir,
  "--app-name", appName,
  "--bundle-identifier", bundleId,
  "--swift",
  "--macos-only",
  "--copy-resources",
  "--no-open",
  "--no-prompt",
  "--force",
]);

// The app window shows the version line and the change log (C11-C13). The packager makes these
// files again in each run, so change them here, before xcodebuild compiles and signs them (CD9).
const appTarget = join(projectDir, appName, appName);
const mainHtml = join(appTarget, "Resources", "Base.lproj", "Main.html");
const changelog = await readFile(join(root, "CHANGELOG.md"), "utf8");
await writeFile(mainHtml, renderAppPage(await readFile(mainHtml, "utf8"), { version: pkg.version, build, changelog }));
const appCss = await readFile(join(root, "src", "popup", "app-window.css"), "utf8");
await appendFile(join(appTarget, "Resources", "Style.css"), `\n${appCss}`);
const storyboard = join(appTarget, "Base.lproj", "Main.storyboard");
await writeFile(storyboard, resizeAppWindow(await readFile(storyboard, "utf8"), { width: 480, height: 600 }));

run("xcodebuild", [
  "-quiet",
  "-project", join(projectDir, appName, `${appName}.xcodeproj`),
  "-scheme", appName,
  "-configuration", "Release",
  "-destination", "generic/platform=macOS",
  "-derivedDataPath", join(projectDir, "build"),
  `MARKETING_VERSION=${pkg.version}`,
  // The packager's project generates Info.plist of the app and of the extension from this setting (CD2).
  `CURRENT_PROJECT_VERSION=${build}`,
  // The packager sets the app's deployment target to the SDK version, so the app runs only on this
  // macOS version and only on Apple silicon. macOS 13 is the oldest system with Safari 18.4.
  "MACOSX_DEPLOYMENT_TARGET=13.0",
  "ARCHS=arm64 x86_64",
  "ONLY_ACTIVE_ARCH=NO",
  "CODE_SIGN_IDENTITY=-",
  "CODE_SIGN_STYLE=Manual",
  "DEVELOPMENT_TEAM=",
  "build",
]);

await mkdir(dirname(installed), { recursive: true });
await rm(installed, { recursive: true, force: true });
run("ditto", [app, installed]);
// xcodebuild registers the built app with Launch Services. Safari then lists the extension of the
// build copy too, so remove that copy and keep only the installed app.
run(lsregister, ["-u", app]);
await rm(join(projectDir, "build"), { recursive: true, force: true });
// Safari finds the extension after the app opens once.
run("open", [installed]);
for (const plist of [appPlist(installed), extensionPlist(installed)]) {
  const found = bundleVersion(plist);
  if (found !== build) throw new Error(`the build number in ${plist} is ${found}, not ${build}`);
}
console.log(`installed ${installed.replace(homedir(), "~")} (version ${pkg.version}, build ${build})`);
