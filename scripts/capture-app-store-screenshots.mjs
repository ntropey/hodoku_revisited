#!/usr/bin/env node
/*
 * Generic App Store screenshot capture for web apps and PWAs.
 *
 * Usage:
 *   node scripts/capture-app-store-screenshots.mjs --config screenshots.config.mjs
 *   node scripts/capture-app-store-screenshots.mjs --config screenshots.config.mjs --only 02
 *   node scripts/capture-app-store-screenshots.mjs --config screenshots.config.mjs --list
 *
 * The config is a JavaScript module with a default export:
 *
 *   export default {
 *     baseUrl: 'http://localhost:5173/',
 *     outputDir: 'store-assets/screenshots',
 *     chrome: { background: '#FFFDF8', appSelector: '.app' },
 *     shots: [
 *       { target: 'iphone-6.3-portrait', file: '01-home.png', path: '/' },
 *       { target: 'iphone-6.3-portrait', file: '02-proof.png', path: '/proof', setup: async (page) => {} },
 *     ],
 *   };
 */
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const DEFAULT_TARGETS = {
  'iphone-6.3-portrait': {
    viewport: { width: 402, height: 874 },
    scale: 3,
    pixels: [1206, 2622],
    chrome: 'iphone',
  },
  'iphone-6.3-landscape': {
    viewport: { width: 874, height: 402 },
    scale: 3,
    pixels: [2622, 1206],
    chrome: 'iphone-landscape',
  },
  'iphone-6.9-portrait': {
    viewport: { width: 440, height: 956 },
    scale: 3,
    pixels: [1320, 2868],
    chrome: 'iphone',
  },
  'iphone-6.9-landscape': {
    viewport: { width: 956, height: 440 },
    scale: 3,
    pixels: [2868, 1320],
    chrome: 'iphone-landscape',
  },
  'ipad-13-portrait': {
    viewport: { width: 1032, height: 1376 },
    scale: 2,
    pixels: [2064, 2752],
    chrome: 'ipad',
  },
  'ipad-13-landscape': {
    viewport: { width: 1376, height: 1032 },
    scale: 2,
    pixels: [2752, 2064],
    chrome: 'ipad',
  },
};

const IPHONE_ICONS = `
<svg width="68" height="20" viewBox="0 0 68 20" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect x="0" y="12" width="3" height="5" rx="1" fill="currentColor"/>
  <rect x="5" y="9" width="3" height="8" rx="1" fill="currentColor"/>
  <rect x="10" y="6" width="3" height="11" rx="1" fill="currentColor"/>
  <rect x="15" y="3" width="3" height="14" rx="1" fill="currentColor"/>
  <path d="M25 9.5C27.2 7.5 30 6.5 33 6.5C36 6.5 38.8 7.5 41 9.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M28.5 13C29.8 11.8 31.3 11.2 33 11.2C34.7 11.2 36.2 11.8 37.5 13" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
  <circle cx="33" cy="16.5" r="1.8" fill="currentColor"/>
  <rect x="47" y="5.5" width="17" height="10" rx="3" stroke="currentColor" stroke-width="1.5"/>
  <rect x="49" y="7.5" width="12" height="6" rx="1.5" fill="currentColor"/>
  <path d="M65 9V13C66.3 12.6 66.3 9.4 65 9Z" fill="currentColor"/>
</svg>`;

const IPAD_ICONS = `
<svg width="44" height="20" viewBox="0 0 44 20" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M2.5 9.5C4.7 7.5 7.5 6.5 10.5 6.5C13.5 6.5 16.3 7.5 18.5 9.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M6 13C7.3 11.8 8.8 11.2 10.5 11.2C12.2 11.2 13.7 11.8 15 13" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
  <circle cx="10.5" cy="16.5" r="1.8" fill="currentColor"/>
  <rect x="23" y="5.5" width="17" height="10" rx="3" stroke="currentColor" stroke-width="1.5"/>
  <rect x="25" y="7.5" width="12" height="6" rx="1.5" fill="currentColor"/>
  <path d="M41 9V13C42.3 12.6 42.3 9.4 41 9Z" fill="currentColor"/>
</svg>`;

function arg(name, fallback = null) {
  const index = process.argv.indexOf(name);
  if (index === -1) return fallback;
  return process.argv[index + 1] ?? fallback;
}

function hasFlag(name) {
  return process.argv.includes(name);
}

function fail(message) {
  console.error(`\n${message}\n`);
  process.exitCode = 1;
}

function asArray(value) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function resolveTargets(config) {
  const configured = config.targets ?? {};
  const names = new Set([...Object.keys(DEFAULT_TARGETS), ...Object.keys(configured)]);
  const targets = {};
  for (const name of names) {
    const base = DEFAULT_TARGETS[name] ?? {};
    const custom = configured[name] ?? {};
    const viewport = { ...(base.viewport ?? {}), ...(custom.viewport ?? {}) };
    const scale = custom.scale ?? base.scale ?? 2;
    const pixels = custom.pixels ?? base.pixels ?? [Math.round(viewport.width * scale), Math.round(viewport.height * scale)];
    targets[name] = {
      ...base,
      ...custom,
      viewport,
      scale,
      pixels,
      chrome: custom.chrome ?? base.chrome ?? 'none',
    };
  }
  return targets;
}

async function loadChromium() {
  const candidates = ['playwright', '@playwright/test'];
  if (process.env.PLAYWRIGHT_MODULE) {
    candidates.push(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  }
  for (const id of candidates) {
    try {
      const module = await import(id);
      if (module.chromium) return module.chromium;
    } catch {
      // Try the next package.
    }
  }
  throw new Error('Playwright is not installed. Add playwright or @playwright/test to the app.');
}

async function settle(page, waitMs) {
  await page.locator('body').waitFor({ state: 'visible' });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await page.waitForTimeout(waitMs);
}

async function addIosChrome(page, target, options = {}) {
  const kind = target.chrome;
  if (!kind || kind === 'none' || options.enabled === false) return false;

  const isPad = kind === 'ipad';
  const isLandscapePhone = kind === 'iphone-landscape';
  const statusEnabled = options.statusBar ?? !isLandscapePhone;
  const status = statusEnabled ? (options.statusHeight ?? (isPad ? 26 : 54)) : 0;
  const background = options.background ?? '#FFFFFF';
  const color = options.color ?? '#000';
  const font = options.font ?? 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  const showHome = options.homeIndicator !== false;
  const showIsland = kind === 'iphone' && options.island !== false;
  const cellular = options.cellular ?? !isPad;

  const selectors = asArray(options.appSelector).filter(Boolean);
  const offsetApp = status > 0 && options.offsetApp !== false && selectors.length > 0;
  const offsetCss = offsetApp
    ? selectors.map((selector) => `
      ${selector} {
        height: calc(100% - ${status}px) !important;
        margin-top: ${status}px !important;
      }
    `).join('\n')
    : '';

  await page.addStyleTag({
    content: `
      #ios-status-bar {
        position: fixed; inset: 0 0 auto 0; height: ${status}px;
        background: ${background}; color: ${color}; z-index: 2147483646;
        pointer-events: none; display: flex; align-items: center;
        justify-content: space-between;
        padding: 0 ${isPad ? 26 : 30}px 0 ${isPad ? 26 : 32}px;
        font: 600 ${options.fontSize ?? (isPad ? 14 : 16)}px/1 ${font};
      }
      #ios-home-indicator {
        position: fixed; left: 50%; bottom: ${isPad ? 8 : 7}px;
        transform: translateX(-50%);
        width: ${options.homeWidth ?? (isPad ? 190 : 140)}px; height: 5px;
        border-radius: 99px; background: ${options.homeColor ?? color};
        z-index: 2147483647; pointer-events: none;
        opacity: ${options.homeOpacity ?? 0.88};
      }
      #ios-island {
        position: fixed; top: 11px; left: 50%; transform: translateX(-50%);
        width: 126px; height: 37px; border-radius: 20px;
        background: ${options.islandColor ?? '#000'};
        z-index: 2147483647; pointer-events: none;
      }
      ${offsetCss}
      ${options.css ?? ''}
    `,
  });

  await page.evaluate(({ status, showHome, showIsland, cellular, isPad, time, icons }) => {
    if (status > 0) {
      const bar = document.createElement('div');
      bar.id = 'ios-status-bar';
      const clock = document.createElement('span');
      clock.textContent = time;
      const iconWrap = document.createElement('span');
      iconWrap.style.display = 'flex';
      iconWrap.style.alignItems = 'center';
      iconWrap.innerHTML = icons;
      bar.append(clock, iconWrap);
      document.body.appendChild(bar);
    }
    if (showHome) {
      const home = document.createElement('div');
      home.id = 'ios-home-indicator';
      document.body.appendChild(home);
    }
    if (showIsland) {
      const island = document.createElement('div');
      island.id = 'ios-island';
      document.body.appendChild(island);
    }
  }, {
    status,
    showHome,
    showIsland,
    cellular,
    isPad,
    time: options.time ?? '9:41',
    icons: isPad || !cellular ? IPAD_ICONS : IPHONE_ICONS,
  });

  if (status > 0 && !offsetApp && options.offsetApp !== false) {
    console.warn(`  warning: chrome status bar is overlaying ${target.chrome}; set chrome.appSelector so the app root moves down`);
  }
  return true;
}

async function validatePng(file, target) {
  const data = await readFile(file);
  if (data.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    throw new Error(`${file} is not a PNG`);
  }
  const width = data.readUInt32BE(16);
  const height = data.readUInt32BE(20);
  const colorType = data[25];
  if (width !== target.pixels[0] || height !== target.pixels[1]) {
    throw new Error(`${file} is ${width}x${height}; expected ${target.pixels[0]}x${target.pixels[1]}`);
  }
  if (colorType === 4 || colorType === 6) {
    throw new Error(`${file} has an alpha channel; App Store screenshots must be opaque`);
  }
  return { width, height, colorType, bytes: data.length };
}

const configPathArg = arg('--config', 'screenshots.config.mjs');
const configPath = path.resolve(configPathArg);
let config;
try {
  const module = await import(pathToFileURL(configPath).href);
  config = module.default;
} catch (error) {
  fail(`Cannot load config ${configPath}\n${error.message}`);
}
if (!config) fail(`Config ${configPath} must have a default export`);

if (config) {
  const baseUrl = (process.env.BASE_URL ?? config.baseUrl ?? 'http://localhost:5173').replace(/\/?$/, '/');
  const outputRoot = path.resolve(path.dirname(configPath), config.outputDir ?? 'store-assets/screenshots');
  const targets = resolveTargets(config);
  const shots = config.shots ?? [];
  const only = arg('--only');

  const selected = shots.filter((shot) => !only || `${shot.target}/${shot.file}`.includes(only));
  if (!selected.length) {
    fail(only ? `No shot matches --only ${only}` : 'The config has no shots');
  } else if (hasFlag('--list')) {
    for (const shot of shots) console.log(`${shot.target}/${shot.file}  ${shot.path ?? '/'}`);
  } else {
    const missing = selected.filter((shot) => !targets[shot.target]);
    if (missing.length) {
      fail(`Unknown target(s): ${[...new Set(missing.map((shot) => shot.target))].join(', ')}\nKnown targets: ${Object.keys(targets).join(', ')}`);
    } else {
      const response = await fetch(baseUrl, { signal: AbortSignal.timeout(5000) }).catch(() => null);
      if (!response?.ok) {
        fail(`Cannot reach ${baseUrl}\nStart the app first, or set baseUrl in the config or BASE_URL in the environment.`);
      } else {
        const chromium = await loadChromium();
        const browser = await chromium.launch();
        let written = 0;

        try {
          for (const shot of selected) {
            const target = targets[shot.target];
            const context = await browser.newContext({
              viewport: target.viewport,
              deviceScaleFactor: target.scale,
              colorScheme: config.colorScheme ?? 'light',
              isMobile: config.isMobile ?? false,
              hasTouch: config.hasTouch ?? true,
              reducedMotion: config.reducedMotion ?? 'reduce',
              locale: config.locale,
              timezoneId: config.timezoneId,
              ...(config.context ?? {}),
            });
            const page = await context.newPage();
            try {
              const url = new URL(shot.path ?? '/', baseUrl).href;
              await page.goto(url, {
                waitUntil: config.waitUntil ?? 'networkidle',
                timeout: config.timeout ?? 45_000,
              });
              await settle(page, shot.settleMs ?? config.settleMs ?? 900);
              if (shot.waitFor) {
                await page.locator(shot.waitFor).first().waitFor({ state: 'visible', timeout: config.timeout ?? 45_000 });
              }
              if (config.beforeEach) await config.beforeEach(page, { target, shot, baseUrl });
              await addIosChrome(page, target, {
                ...(config.chrome ?? {}),
                ...(shot.chrome ?? {}),
              });
              await page.waitForTimeout(250);
              if (shot.setup) await shot.setup(page, { target, shot, baseUrl });
              await page.evaluate(() => document.fonts.ready);
              await page.waitForTimeout(shot.settleAfterSetupMs ?? config.settleAfterSetupMs ?? 350);

              const outFile = path.join(outputRoot, targetName(shot.target), shot.file);
              await mkdir(path.dirname(outFile), { recursive: true });
              await page.screenshot({
                path: outFile,
                animations: 'disabled',
                caret: 'hide',
                fullPage: Boolean(shot.fullPage),
              });
              const info = await validatePng(outFile, target);
              written += 1;
              console.log(`wrote ${path.relative(process.cwd(), outFile)} (${info.width}x${info.height}, ${Math.round(info.bytes / 1024)} KB)`);
            } finally {
              await context.close();
            }
          }
          console.log(`\n${written} screenshot${written === 1 ? '' : 's'} in ${path.relative(process.cwd(), outputRoot)}`);
        } finally {
          await browser.close();
        }
      }
    }
  }
}

function targetName(name) {
  return name;
}
