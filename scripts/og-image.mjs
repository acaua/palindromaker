// Renders the 1200×630 social preview card into public/og.png.
// Run: node scripts/og-image.mjs
import { readFileSync } from "node:fs";

import { chromium } from "../e2e/resolve-playwright.mjs";

const font = readFileSync(
  new URL(
    "../node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2",
    import.meta.url,
  ),
).toString("base64");

const html = `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <style>
      @font-face {
        font-family: Bricolage;
        src: url(data:font/woff2;base64,${font});
        font-weight: 200 800;
      }
      * { box-sizing: border-box; }
      html, body { margin: 0; width: 1200px; height: 630px; }
      body {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        padding: 64px 72px;
        background: #e3efec;
        font-family: Bricolage, sans-serif;
        color: #3b1673;
      }
      .name { font-size: 52px; font-weight: 800; letter-spacing: -0.02em; }
      .sheet { background: #fff; border-radius: 40px; padding: 56px 60px 64px; }
      .palindrome { font-size: 107px; line-height: 1.2; font-weight: 500; font-kerning: none; white-space: nowrap; }
      .first { color: #4c1d95; }
      .second { color: #0b6e5f; }
      .center { color: #fff; background: #4c1d95; border-radius: 10px; }
      .tagline { font-size: 36px; color: #4d5f62; }
    </style>
  </head>
  <body>
    <div class="name">Palindromaker</div>
    <div class="sheet">
      <div class="palindrome"><span class="first">A grama </span><span class="center">é</span><span class="second"> amarga</span></div>
    </div>
    <div class="tagline">Crie palíndromos com feedback em tempo real.</div>
  </body>
</html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({
  path: new URL("../public/og.png", import.meta.url).pathname,
  type: "png",
});
await browser.close();
console.log("wrote public/og.png");
