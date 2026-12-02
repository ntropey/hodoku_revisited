export default {
  baseUrl: 'http://127.0.0.1:4173/',
  outputDir: 'store-assets/screenshots',
  waitUntil: 'load',
  timeout: 45_000,
  colorScheme: 'light',
  reducedMotion: 'reduce',
  locale: 'en-US',
  timezoneId: 'America/New_York',

  chrome: {
    background: '#FFFDF8',
    color: '#1C1B18',
    font: "'IBM Plex Sans', system-ui, -apple-system, sans-serif",
    appSelector: '#root',
    time: '9:41',
    cellular: true,
  },

  shots: [
    // iPhone 6.9-inch (1320 x 2868) — accepted in App Store Connect APP_IPHONE_67
    {
      target: 'iphone-6.9-portrait',
      file: '01-board.png',
      path: '/',
      waitFor: '.board .cell',
      settleMs: 1200,
    },
    {
      target: 'iphone-6.9-portrait',
      file: '02-hint.png',
      path: '/',
      waitFor: '.board .cell',
      settleMs: 800,
      setup: async (page) => {
        await page.locator('.grab').click();
        await page.waitForTimeout(400);
        await page.getByRole('button', { name: 'Get a hint' }).click();
        await page.waitForTimeout(3500);
      },
    },
    {
      target: 'iphone-6.9-portrait',
      file: '03-all-steps.png',
      path: '/',
      waitFor: '.board .cell',
      settleMs: 800,
      setup: async (page) => {
        const scope = page.locator('.sheetcol');
        await scope.locator('.grab').click();
        await page.waitForTimeout(400);
        await scope.getByRole('tab', { name: 'All steps' }).click();
        const allSteps = scope.locator('.allsteps');
        const findAll = scope.getByRole('button', { name: 'Find all steps' });
        await allSteps.or(findAll).waitFor({ state: 'visible', timeout: 10000 });
        if (!(await allSteps.isVisible())) {
          await findAll.click({ timeout: 5000 }).catch(() => {});
        }
        await allSteps.waitFor({ state: 'visible', timeout: 15000 });
        await page.waitForTimeout(800);
      },
    },
    {
      target: 'iphone-6.9-portrait',
      file: '04-colors.png',
      path: '/',
      waitFor: '.board .cell',
      settleMs: 800,
      setup: async (page) => {
        await page.getByRole('button', { name: 'Color', exact: true }).click();
        await page.waitForTimeout(300);
        const swatches = page.locator('.swatches .swatch');
        const cells = page.locator('.board .cell');
        const patterns = [
          [30, 1], [31, 2], [32, 3],
          [39, 2], [40, 3], [41, 1],
          [48, 3], [49, 1], [50, 2],
          [3, 4], [12, 5], [21, 6],
        ];
        for (const [cell, color] of patterns) {
          await swatches.nth(color).click();
          await cells.nth(cell).click();
        }
        await page.waitForTimeout(400);
      },
    },
    {
      target: 'iphone-6.9-portrait',
      file: '05-learning.png',
      path: '/',
      waitFor: '.board .cell',
      settleMs: 800,
      setup: async (page) => {
        await page.locator('.menu.narrow > button').click();
        await page.getByRole('menuitem', { name: /Learning/ }).click();
        await page.waitForTimeout(700);
      },
    },

    // iPad 13-inch (2064 x 2752) — APP_IPAD_PRO_3GEN_129
    {
      target: 'ipad-13-portrait',
      file: '01-board.png',
      path: '/',
      waitFor: '.board .cell',
      settleMs: 1200,
    },
    {
      target: 'ipad-13-portrait',
      file: '02-hint.png',
      path: '/',
      waitFor: '.board .cell',
      settleMs: 800,
      setup: async (page) => {
        await page.getByRole('button', { name: 'Get a hint' }).click();
        await page.waitForTimeout(3500);
      },
    },
    {
      target: 'ipad-13-portrait',
      file: '03-all-steps.png',
      path: '/',
      waitFor: '.board .cell',
      settleMs: 800,
      setup: async (page) => {
        const scope = page.locator('.sidecol');
        await scope.getByRole('tab', { name: 'All steps' }).click();
        const allSteps = scope.locator('.allsteps');
        const findAll = scope.getByRole('button', { name: 'Find all steps' });
        await allSteps.or(findAll).waitFor({ state: 'visible', timeout: 10000 });
        if (!(await allSteps.isVisible())) {
          await findAll.click({ timeout: 5000 }).catch(() => {});
        }
        await allSteps.waitFor({ state: 'visible', timeout: 15000 });
        await page.waitForTimeout(800);
      },
    },
    {
      target: 'ipad-13-portrait',
      file: '04-learning.png',
      path: '/',
      waitFor: '.board .cell',
      settleMs: 800,
      setup: async (page) => {
        const narrow = page.locator('.menu.narrow > button');
        if (await narrow.isVisible()) {
          await narrow.click();
          await page.getByRole('menuitem', { name: /Learning/ }).click();
        } else {
          await page.getByRole('button', { name: /Game/ }).click();
          await page.getByRole('menuitem', { name: /Learning/ }).click();
        }
        await page.waitForTimeout(700);
      },
    },
  ],
};
