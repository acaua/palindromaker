// Renders the 1200×630 social preview card into public/og.png.
// Run: node scripts/og-image.mjs
import { chromium } from "../e2e/resolve-playwright.mjs";

const html = `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <style>
      * { box-sizing: border-box; }
      html, body { margin: 0; width: 1200px; height: 630px; }
      body {
        display: flex;
        align-items: center;
        justify-content: center;
        background: #faf8f5;
        font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
        color: #111827;
      }
      .card {
        width: 1040px;
        padding: 72px 80px;
        border-radius: 32px;
        background: #ffffff;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06), 0 40px 90px -40px rgba(0, 0, 0, 0.28);
      }
      .brand { display: flex; align-items: center; gap: 18px; }
      .mark { font-size: 64px; line-height: 1; color: #7c3aed; }
      .name { font-size: 56px; font-weight: 800; letter-spacing: -0.03em; }
      .tagline { margin-top: 28px; font-size: 34px; line-height: 1.35; color: #4b5563; }
      .palindrome {
        margin-top: 40px;
        display: inline-block;
        padding: 18px 26px;
        border-radius: 16px;
        background: #f5f3ff;
        color: #5b21b6;
        font-size: 40px;
        font-weight: 700;
        letter-spacing: -0.01em;
      }
      .accent { margin-top: 34px; height: 10px; width: 180px; border-radius: 999px; background: #7c3aed; }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="brand">
        <span class="mark">↔</span>
        <span class="name">Palindromaker</span>
      </div>
      <p class="tagline">Crie palíndromos com feedback em tempo real.</p>
      <div class="palindrome">A grama é amarga</div>
      <div class="accent"></div>
    </div>
  </body>
</html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html, { waitUntil: "load" });
await page.screenshot({
  path: new URL("../public/og.png", import.meta.url).pathname,
  type: "png",
});
await browser.close();
console.log("wrote public/og.png");
