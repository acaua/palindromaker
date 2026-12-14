#!/usr/bin/env node
// Builds the link-only community challenge pack from
// src/lib/community/challenges.csv. The CSV is the maintainer's weekly surface:
// update lastUpdated when it is edited, and keep only verified links (no theme
// text or participant text). Run without flags to write challenges.ts, with
// --check to verify it is up to date, or with --stdout to print the module.
import { readFileSync, writeFileSync } from "node:fs";

const CSV_URL = new URL("../src/lib/community/challenges.csv", import.meta.url);
const OUTPUT_URL = new URL("../src/lib/community/challenges.ts", import.meta.url);
const OUTPUT_LABEL = "src/lib/community/challenges.ts";

const COLUMNS = [
  "number",
  "date",
  "closesAt",
  "curator",
  "announcement",
  "results",
  "tags",
  "source",
  "verified",
];
const SOURCES = new Set(["bluesky", "x-resgate", "community-export"]);

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const INSTANT_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const TAG_PATTERN = /^#[^\s#]+$/;

const fail = (message) => {
  throw new Error(message);
};

const isDay = (value) => {
  if (typeof value !== "string") return false;
  const match = DAY_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
};

const isInstant = (value) =>
  typeof value === "string" && INSTANT_PATTERN.test(value) && !Number.isNaN(Date.parse(value));

const isHttpsUrl = (value) => {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname !== "";
  } catch {
    return false;
  }
};

const parseCsvLine = (line, lineNumber) => {
  const fields = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted) {
      if (char === '"') {
        if (line[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      if (field !== "") fail(`line ${lineNumber}: unexpected quote`);
      quoted = true;
    } else if (char === ",") {
      fields.push(field);
      field = "";
    } else {
      field += char;
    }
  }
  if (quoted) fail(`line ${lineNumber}: unterminated quote`);
  fields.push(field);
  return fields;
};

const parsePack = () => {
  const input = readFileSync(CSV_URL, "utf8").replace(/\r\n?/g, "\n");
  const lines = input.split("\n");
  const metadata = {};
  let cursor = 0;

  while (cursor < lines.length && (lines[cursor].startsWith("#") || lines[cursor].trim() === "")) {
    const match = /^#\s*(version|lastUpdated|nextExpected)=(.*)$/.exec(lines[cursor].trim());
    if (match) {
      if (metadata[match[1]] !== undefined) fail(`duplicate metadata "${match[1]}"`);
      metadata[match[1]] = match[2].trim();
    }
    cursor += 1;
  }

  const headerLine = lines[cursor] ?? "";
  const header = parseCsvLine(headerLine, cursor + 1).map((column) => column.trim());
  if (header.join(",") !== COLUMNS.join(",")) {
    fail(`CSV header must be: ${COLUMNS.join(",")}`);
  }

  if (metadata.version !== "1") fail('metadata must include "# version=1"');
  if (!isDay(metadata.lastUpdated ?? "")) {
    fail('metadata must include "# lastUpdated=YYYY-MM-DD"');
  }
  if (metadata.nextExpected !== undefined && !isDay(metadata.nextExpected)) {
    fail('metadata "# nextExpected=" must be a YYYY-MM-DD date');
  }

  const challenges = [];
  const seen = new Set();
  for (let index = cursor + 1; index < lines.length; index += 1) {
    const raw = lines[index];
    if (raw.trim() === "") continue;
    const lineNumber = index + 1;
    if (raw.trimStart().startsWith("#")) {
      fail(`line ${lineNumber}: comments are only allowed before the header`);
    }
    const fields = parseCsvLine(raw, lineNumber);
    if (fields.length !== COLUMNS.length) {
      fail(`line ${lineNumber}: expected ${COLUMNS.length} columns, got ${fields.length}`);
    }
    const row = Object.fromEntries(
      COLUMNS.map((column, position) => [column, fields[position].trim()]),
    );

    if (!/^\d+$/.test(row.number)) fail(`line ${lineNumber}: number must be a positive integer`);
    const number = Number(row.number);
    if (!Number.isSafeInteger(number) || number <= 0) {
      fail(`line ${lineNumber}: number must be a positive integer`);
    }
    if (seen.has(number)) fail(`line ${lineNumber}: duplicate challenge number #${number}`);
    seen.add(number);

    if (row.date !== "" && !isDay(row.date)) {
      fail(`line ${lineNumber}: date must be a YYYY-MM-DD date`);
    }
    if (row.closesAt !== "" && !isInstant(row.closesAt)) {
      fail(`line ${lineNumber}: closesAt must be an ISO timestamp with a timezone`);
    }
    if (row.date !== "" && row.closesAt !== "") {
      const startsAt = Date.parse(`${row.date}T00:00:00-03:00`);
      const closesAt = Date.parse(row.closesAt);
      if (closesAt < startsAt) {
        fail(`line ${lineNumber}: closesAt must not be before the date`);
      }
    }
    if (!isHttpsUrl(row.announcement)) {
      fail(`line ${lineNumber}: announcement must be an https URL`);
    }
    if (row.results !== "" && !isHttpsUrl(row.results)) {
      fail(`line ${lineNumber}: results must be an https URL`);
    }

    const tags = row.tags === "" ? [] : row.tags.split(/\s+/);
    if (tags.length === 0 || tags.some((tag) => !TAG_PATTERN.test(tag))) {
      fail(`line ${lineNumber}: tags must be space-separated hashtags`);
    }
    if (new Set(tags).size !== tags.length) {
      fail(`line ${lineNumber}: tags must not repeat`);
    }
    if (!SOURCES.has(row.source)) {
      fail(`line ${lineNumber}: unknown source "${row.source}"`);
    }
    if (row.verified !== "true" && row.verified !== "false") {
      fail(`line ${lineNumber}: verified must be true or false`);
    }

    const challenge = { number };
    if (row.date !== "") challenge.date = row.date;
    if (row.closesAt !== "") challenge.closesAt = row.closesAt;
    if (row.curator !== "") challenge.curator = row.curator;
    challenge.announcement = row.announcement;
    if (row.results !== "") challenge.results = row.results;
    challenge.tags = tags;
    // There is no status column: an X-era resgate with no schedule is an
    // explicit closed archive row. Any other undated row is a maintainer
    // mistake rather than something to infer a status for.
    if (row.date === "" && row.closesAt === "") {
      if (row.source !== "x-resgate") {
        fail(`line ${lineNumber}: undated rows are only allowed for source x-resgate`);
      }
      challenge.status = "closed";
    }
    challenge.source = row.source;
    challenge.verified = row.verified === "true";
    challenges.push(challenge);
  }

  challenges.sort((left, right) => left.number - right.number);

  return {
    version: 1,
    lastUpdated: metadata.lastUpdated,
    ...(metadata.nextExpected !== undefined ? { nextExpected: metadata.nextExpected } : {}),
    challenges,
  };
};

const quote = (value) => JSON.stringify(value);

const renderChallenge = (challenge) => {
  const lines = ["    {"];
  const push = (key, value) => lines.push(`      ${key}: ${value},`);
  push("number", String(challenge.number));
  if (challenge.date !== undefined) push("date", quote(challenge.date));
  if (challenge.closesAt !== undefined) push("closesAt", quote(challenge.closesAt));
  if (challenge.curator !== undefined) push("curator", quote(challenge.curator));
  push("announcement", quote(challenge.announcement));
  if (challenge.results !== undefined) push("results", quote(challenge.results));
  push("tags", `[${challenge.tags.map(quote).join(", ")}]`);
  if (challenge.status !== undefined) push("status", quote(challenge.status));
  push("source", quote(challenge.source));
  push("verified", String(challenge.verified));
  lines.push("    }");
  return lines.join("\n");
};

const renderPack = (pack) => {
  const lines = [
    "// Generated by scripts/community-pack.mjs from src/lib/community/challenges.csv.",
    "// Do not edit by hand: edit the CSV and run `node scripts/community-pack.mjs`.",
    'import type { CommunityPack } from "@/lib/community/types";',
    "",
    "export const COMMUNITY_PACK: CommunityPack = {",
    `  version: ${pack.version},`,
    `  lastUpdated: ${quote(pack.lastUpdated)},`,
  ];
  if (pack.nextExpected !== undefined) {
    lines.push(`  nextExpected: ${quote(pack.nextExpected)},`);
  }
  lines.push("  challenges: [");
  for (const challenge of pack.challenges) lines.push(`${renderChallenge(challenge)},`);
  lines.push("  ],", "};", "");
  return lines.join("\n");
};

const main = () => {
  const args = process.argv.slice(2);
  if (
    args.length > 1 ||
    (args[0] !== undefined && args[0] !== "--check" && args[0] !== "--stdout")
  ) {
    fail("usage: node scripts/community-pack.mjs [--check | --stdout]");
  }

  const pack = parsePack();
  const output = renderPack(pack);

  if (args[0] === "--stdout") {
    process.stdout.write(output);
    return;
  }

  if (args[0] === "--check") {
    let existing;
    try {
      existing = readFileSync(OUTPUT_URL, "utf8");
    } catch {
      fail(`${OUTPUT_LABEL} is missing; run node scripts/community-pack.mjs`);
    }
    if (existing !== output) {
      fail(`${OUTPUT_LABEL} is out of date; run node scripts/community-pack.mjs`);
    }
    console.log(`${OUTPUT_LABEL} is up to date (${pack.challenges.length} challenges).`);
    return;
  }

  writeFileSync(OUTPUT_URL, output);
  console.log(`wrote ${OUTPUT_LABEL} (${pack.challenges.length} challenges).`);
};

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
