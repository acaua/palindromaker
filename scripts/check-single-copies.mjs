#!/usr/bin/env node
// ProseMirror and TipTap compare classes with `instanceof` across package
// boundaries: two copies of prosemirror-transform make `ReplaceStep
// instanceof` fail in mirror-extension.ts, and mirror editing silently stops.
// A dependency bump can reintroduce a second copy without any test noticing,
// so fail the check when the lockfile resolves one of these packages to more
// than one version.
import { readFileSync } from "node:fs";

const SINGLE = [/^prosemirror-/, /^@tiptap\/(core|pm)$/];

const lockfile = new URL("../pnpm-lock.yaml", import.meta.url);
const text = readFileSync(lockfile, "utf8");

// Package keys are two-space indented lines such as `  prosemirror-view@1.44.4:`
// or `  '@tiptap/core@3.35.3(...)':`; the peer suffix in parentheses is dropped.
const versions = new Map();
for (const match of text.matchAll(/^ {2}'?(@?[^@\s'(]+)@([^(':\s]+)/gm)) {
  const [, name, version] = match;
  if (!SINGLE.some((pattern) => pattern.test(name))) continue;
  if (!versions.has(name)) versions.set(name, new Set());
  versions.get(name).add(version);
}

if (!versions.has("prosemirror-transform")) {
  console.error("check-single-copies: prosemirror-transform is missing from pnpm-lock.yaml");
  process.exit(1);
}

const duplicated = [...versions].filter(([, found]) => found.size > 1);
if (duplicated.length > 0) {
  for (const [name, found] of duplicated) {
    console.error(`${name} resolves to more than one version: ${[...found].join(", ")}`);
  }
  console.error(
    "Run `pnpm why <name>` and add a pnpm override in pnpm-workspace.yaml so one copy remains.",
  );
  process.exit(1);
}

console.log(`Single copies: ${versions.size} ProseMirror/TipTap packages checked.`);
