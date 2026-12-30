#!/usr/bin/env node
// The app is MIT and bundles third-party code. A GPL/AGPL/SSPL production
// dependency would change the distribution terms, so fail the build instead of
// discovering it at release time. The dictionary data is covered separately by
// THIRD_PARTY_NOTICES.md and is not part of the npm graph.
import { execFileSync } from "node:child_process";

const ALLOWED = new Set([
  "MIT",
  "ISC",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "Apache-2.0",
  "Unlicense",
  "0BSD",
  "CC0-1.0",
  "BlueOak-1.0.0",
  // fonts: free to bundle and serve, and it does not reach the app's own code
  "OFL-1.1",
]);

const raw = execFileSync("pnpm", ["licenses", "list", "--prod", "--json"], {
  encoding: "utf8",
  maxBuffer: 20 * 1024 * 1024,
});
const byLicense = JSON.parse(raw);
const disallowed = [];
const unknown = [];

for (const [license, packages] of Object.entries(byLicense)) {
  const names = packages.map((pkg) => `${pkg.name}@${pkg.versions.join(",")}`);
  if (!ALLOWED.has(license)) {
    if (license === "Unknown") unknown.push(...names);
    else disallowed.push({ license, names });
  }
}

if (unknown.length > 0) {
  console.error(`Production dependencies with an unknown license:\n  ${unknown.join("\n  ")}`);
}
for (const { license, names } of disallowed) {
  console.error(`${license} production dependencies:\n  ${names.join("\n  ")}`);
}
if (unknown.length > 0 || disallowed.length > 0) {
  console.error("\nUpdate THIRD_PARTY_NOTICES.md or replace the dependency before shipping.");
  process.exit(1);
}

const count = Object.values(byLicense).reduce((total, packages) => total + packages.length, 0);
console.log(
  `Licenses OK: ${count} production packages across ${Object.keys(byLicense).length} licenses.`,
);
