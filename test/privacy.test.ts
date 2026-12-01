// The privacy policy in README.md names each stored key (chrome-web-store-release spec W5, WI4).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

function privacySection(readme: string): string {
  const start = readme.indexOf("\n## Privacy\n");
  expect(start, "README.md has no section ## Privacy").toBeGreaterThanOrEqual(0);
  const end = readme.indexOf("\n## ", start + 1);
  return readme.slice(start, end === -1 ? undefined : end);
}

describe("README privacy policy (spec WI4)", () => {
  it("WI4: names each storage.local key of src/settings.ts", () => {
    const keys = [...read("src/settings.ts").matchAll(/const \w+_KEY = "([^"]+)"/g)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThan(0);
    const section = privacySection(read("README.md"));
    for (const key of keys) expect(section, `key ${key}`).toContain(`\`${key}\``);
  });
});
