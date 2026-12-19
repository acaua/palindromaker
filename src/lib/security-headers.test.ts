import { readFileSync } from "node:fs";
import { describe, expect, test } from "vite-plus/test";

import { BSKY_API, BSKY_EMBED } from "@/lib/bluesky-post";

// The deployed CSP (public/_headers, served by Cloudflare) is the only
// thing standing between the app and Bluesky: pnpm dev/preview never
// serve _headers, and the e2e suite stubs every Bluesky host, so only
// this file-content test guards the allowlist. Tightening the CSP
// without these hosts breaks Explore and the post reader on deploys
// only, surfacing as the generic "couldn't load" error. The expected
// origins are read off the app's own constants so the two cannot drift.
const headers = readFileSync(new URL("../../public/_headers", import.meta.url), "utf8");

type HeadersDirective = "connect-src" | "frame-src" | "script-src";

const deployedCsp = (): string => {
  const line = headers
    .split("\n")
    .find((entry) => entry.trimStart().startsWith("Content-Security-Policy:"));
  if (!line) throw new Error("Content-Security-Policy not found in public/_headers");
  return line;
};

const headersDirective = (name: HeadersDirective): string[] => {
  const match = new RegExp(`${name} ([^;]+)`).exec(deployedCsp());
  if (!match) throw new Error(`${name} not found in the deployed CSP`);
  return match[1].split(/\s+/);
};

describe("deployed CSP", () => {
  test("connect-src allowlists the Bluesky API origin", () => {
    expect(headersDirective("connect-src")).toContain(new URL(BSKY_API).origin);
  });

  test("connect-src allowlists the EU Sentry ingest host", () => {
    expect(headersDirective("connect-src")).toContain("https://*.ingest.de.sentry.io");
  });

  test("script-src allowlists GoatCounter and the Cloudflare Web Analytics beacon", () => {
    const scriptSrc = headersDirective("script-src");
    expect(scriptSrc).toContain("https://gc.zgo.at");
    // Cloudflare's automatic beacon uses a versioned path under
    // /beacon.min.js; the origin covers all of them.
    expect(scriptSrc).toContain("https://static.cloudflareinsights.com");
  });

  test("connect-src keeps 'self' for the automatic Cloudflare Web Analytics beacon", () => {
    // Automatic injection posts to the site's own /cdn-cgi/rum endpoint.
    expect(headersDirective("connect-src")).toContain("'self'");
  });

  test("sends HSTS for the public origin", () => {
    expect(headers).toContain("Strict-Transport-Security: max-age=31536000; includeSubDomains");
  });

  test("frame-src allowlists the Bluesky embed origin", () => {
    expect(headersDirective("frame-src")).toContain(new URL(BSKY_EMBED).origin);
  });
});

describe("deployed asset caching", () => {
  const cacheControlFor = (path: string): string => {
    const lines = headers.split("\n");
    const at = lines.findIndex((line) => line.trim() === path);
    if (at === -1) throw new Error(`no _headers rule for ${path}`);
    for (const line of lines.slice(at + 1)) {
      if (line.trim() === "") break;
      if (line.trimStart().startsWith("Cache-Control:")) {
        return line.split(":", 2)[1].trim();
      }
    }
    throw new Error(`no Cache-Control for ${path}`);
  };

  test("hashed assets are immutable for a year", () => {
    const cacheControl = cacheControlFor("/assets/*");
    expect(cacheControl).toContain("max-age=31536000");
    expect(cacheControl).toContain("immutable");
  });

  test("dictionaries keep the week-long stale-while-revalidate window", () => {
    const cacheControl = cacheControlFor("/dictionary/*");
    expect(cacheControl).toContain("max-age=604800");
    expect(cacheControl).toContain("stale-while-revalidate=86400");
  });
});
