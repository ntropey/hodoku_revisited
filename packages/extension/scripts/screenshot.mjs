/*
 * Hodoku Revisited. GPL-3.0-or-later; see LICENSE.
 * Captures the 400x820 side panel view and the 1280x800 Chrome Web Store editorial screenshot.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright } from './playwright-loader.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const extensionPath = path.join(root, 'dist');
const screenshotsDir = path.join(root, 'screenshots');
const panelOutPath = path.join(screenshotsDir, 'sidepanel.png');
const storeOutPath = path.join(screenshotsDir, 'store-1280x800.png');
const iconPath = path.join(root, 'icons', 'icon-128.png');

async function populateSampleBoard(page) {
  const sample = await page.evaluate(async () => {
    const data = await chrome.storage.local.get('hodoku:state:v1');
    const state = data['hodoku:state:v1'];
    if (!state?.meta?.solution) return null;
    const editable = [];
    for (let i = 0; i < state.values.length; i++) {
      if (state.values[i] === 0) editable.push({ cell: i, digit: state.meta.solution[i] });
    }
    return editable;
  });

  if (!sample || sample.length < 7) return;

  // Fill a few real solution digits so the board looks active without solving it
  for (const idx of [0, 1, 2, 5]) {
    const { cell, digit } = sample[idx];
    await page.locator(`.cell[data-cell="${cell}"]`).click();
    await page.locator(`.digit[data-digit="${digit}"]`).click();
  }

  // Add pencil marks in an adjacent empty cell
  await page.locator('#notes').click();
  const noteTarget = sample[3].cell;
  await page.locator(`.cell[data-cell="${noteTarget}"]`).click();
  for (const d of [2, 5, 8]) {
    await page.locator(`.digit[data-digit="${d}"]`).click();
  }
  await page.locator('#notes').click();

  // Leave a nearby filled cell or empty cell selected so peer and same-digit highlights show
  await page.locator(`.cell[data-cell="${sample[4].cell}"]`).click();
}

function buildStoreHtml(iconDataUrl, panelDataUrl) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <style>
      * { box-sizing: border-box; }
      html, body {
        margin: 0;
        padding: 0;
        width: 1280px;
        height: 800px;
        overflow: hidden;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
        background: #f5f2ea;
        color: #1c1b18;
      }
      .frame {
        display: flex;
        width: 1280px;
        height: 800px;
      }
      .editorial {
        position: relative;
        width: 880px;
        height: 800px;
        padding: 64px 68px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        background:
          radial-gradient(circle at 12% 16%, rgba(43, 78, 162, 0.08), transparent 45%),
          radial-gradient(circle at 86% 84%, rgba(243, 229, 176, 0.45), transparent 48%),
          #f5f2ea;
        border-right: 1px solid #d9d3c5;
      }
      .badge {
        display: inline-flex;
        align-items: center;
        gap: 12px;
        align-self: flex-start;
        padding: 10px 18px 10px 12px;
        background: #fffdf8;
        border: 1px solid #d9d3c5;
        border-radius: 999px;
        box-shadow: 0 2px 10px rgba(40, 34, 20, 0.06);
      }
      .badge img {
        width: 30px;
        height: 30px;
        border-radius: 7px;
        display: block;
      }
      .badge span {
        font-family: Georgia, 'Times New Roman', serif;
        font-size: 20px;
        font-weight: 700;
        letter-spacing: -0.01em;
      }
      .badge em {
        font-style: normal;
        color: #2b4ea2;
      }
      .hero {
        max-width: 720px;
      }
      .eyebrow {
        margin: 0 0 18px;
        font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
        font-size: 14px;
        font-weight: 700;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        color: #2b4ea2;
      }
      h1 {
        margin: 0 0 22px;
        font-family: Georgia, 'Times New Roman', serif;
        font-size: 56px;
        line-height: 1.08;
        font-weight: 700;
        letter-spacing: -0.02em;
        color: #1c1b18;
      }
      .sub {
        margin: 0 0 34px;
        font-size: 21px;
        line-height: 1.5;
        color: #55524a;
        max-width: 620px;
      }
      .pills {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
      }
      .pill {
        display: inline-flex;
        align-items: center;
        gap: 9px;
        padding: 11px 18px;
        background: #fffdf8;
        border: 1px solid #d9d3c5;
        border-radius: 999px;
        font-size: 16px;
        font-weight: 600;
        color: #1c1b18;
        box-shadow: 0 2px 8px rgba(40, 34, 20, 0.05);
      }
      .pill::before {
        content: '';
        width: 9px;
        height: 9px;
        border-radius: 50%;
        background: #2b4ea2;
      }
      .meta-strip {
        display: flex;
        align-items: center;
        gap: 28px;
        padding-top: 22px;
        border-top: 1px solid #d9d3c5;
        font-size: 15px;
        color: #55524a;
      }
      .meta-strip strong {
        color: #1c1b18;
      }
      .panel-slot {
        width: 400px;
        height: 800px;
        flex: 0 0 400px;
        background: #fffdf8;
        box-shadow: -8px 0 28px rgba(28, 27, 24, 0.08);
      }
      .panel-slot img {
        display: block;
        width: 400px;
        height: 800px;
      }
    </style>
  </head>
  <body>
    <div class="frame">
      <section class="editorial">
        <div class="badge">
          <img src="${iconDataUrl}" alt="">
          <span>Hodoku <em>Revisited</em></span>
        </div>

        <div class="hero">
          <p class="eyebrow">Browser Side Panel Puzzle</p>
          <h1>Classic Sudoku in Your Browser Side Panel</h1>
          <p class="sub">
            Clean logic puzzles built for focused breaks alongside any tab.
            Five calibrated difficulty levels, pencil marks, and automatic local saving.
          </p>
          <div class="pills">
            <span class="pill">100% Offline Engine</span>
            <span class="pill">Unique Logic Solutions</span>
            <span class="pill">Zero Ads or Tracking</span>
          </div>
        </div>

        <div class="meta-strip">
          <span><strong>5 Levels</strong> · Easy to Extreme</span>
          <span><strong>Pencil Notes</strong> · Keyboard &amp; Click</span>
          <span><strong>Local Save</strong> · Always Ready</span>
        </div>
      </section>
      <div class="panel-slot">
        <img src="${panelDataUrl}" width="400" height="800" alt="Hodoku Revisited side panel">
      </div>
    </div>
  </body>
</html>`;
}

async function main() {
  const { chromium } = loadPlaywright();
  fs.mkdirSync(screenshotsDir, { recursive: true });

  const context = await chromium.launchPersistentContext('', {
    headless: false,
    viewport: { width: 400, height: 820 },
    deviceScaleFactor: 1,
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ],
  });

  try {
    let worker = context.serviceWorkers()[0];
    if (!worker) {
      worker = await context.waitForEvent('serviceworker', { timeout: 15000 }).catch(() => null);
    }
    const workerUrl = worker?.url() ?? '';
    const base = workerUrl.startsWith('chrome-extension://')
      ? `chrome-extension://${new URL(workerUrl).host}`
      : null;
    if (!base) throw new Error('extension service worker did not start');

    const page = await context.newPage();
    await page.goto(`${base}/sidepanel.html`);
    await page.waitForSelector('.cell', { timeout: 15000 });
    await page.waitForTimeout(400);

    await populateSampleBoard(page);
    await page.waitForTimeout(250);
    await page.screenshot({ path: panelOutPath });
    console.log(`screenshot written: ${panelOutPath}`);

    await page.setViewportSize({ width: 400, height: 800 });
    await page.waitForTimeout(200);
    const panelBuffer = await page.screenshot({ type: 'png' });
    const panelDataUrl = `data:image/png;base64,${panelBuffer.toString('base64')}`;
    const iconDataUrl = `data:image/png;base64,${fs.readFileSync(iconPath).toString('base64')}`;

    const storePage = await context.newPage();
    await storePage.setViewportSize({ width: 1280, height: 800 });
    await storePage.setContent(buildStoreHtml(iconDataUrl, panelDataUrl));
    await storePage.waitForTimeout(150);
    await storePage.screenshot({ path: storeOutPath });
    console.log(`screenshot written: ${storeOutPath}`);
  } finally {
    await context.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
