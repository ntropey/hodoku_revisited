/*
 * Hodoku Revisited. GPL-3.0-or-later; see LICENSE.
 * Playwright smoke test: loads the built extension, verifies 81 cells, given lock, digit placement,
 * pencil-note bitmask persistence across reload, row-boundary arrow navigation, and modal confirm.
 */
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadPlaywright } from './playwright-loader.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.resolve(__dirname, '../dist');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

/** Chrome derives the extension ID from the first 32 hex chars of the MD5 of the load path. */
function extensionId(loadPath) {
  const hex = createHash('md5').update(loadPath).digest('hex').slice(0, 32);
  return hex.replace(/[0-9a-f]/g, (char) => String.fromCharCode(97 + parseInt(char, 16)));
}

async function main() {
  const { chromium } = loadPlaywright();
  const context = await chromium.launchPersistentContext('', {
    headless: false,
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
    const origin = workerUrl.startsWith('chrome-extension://')
      ? `chrome-extension://${new URL(workerUrl).host}`
      : `chrome-extension://${extensionId(extensionPath)}`;
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    await page.goto(`${origin}/sidepanel.html`);
    try {
      await page.waitForSelector('.cell', { timeout: 15000 });
    } catch (error) {
      console.error('page errors:', errors);
      console.error('status:', await page.locator('#status').textContent().catch(() => 'n/a'));
      console.error('html:', (await page.content()).slice(0, 600));
      throw error;
    }

    const totalCells = await page.locator('.cell').count();
    assert(totalCells === 81, `expected 81 cells, got ${totalCells}`);

    const givenCells = await page.locator('.cell.given').count();
    const editableCells = await page.locator('.cell:not(.given)').count();
    assert(givenCells >= 17, `expected >= 17 given cells, got ${givenCells}`);
    assert(editableCells > 0, `expected editable cells, got ${editableCells}`);

    // Verify clean digit pad (no spoiler counts)
    const digitCountLabels = await page.locator('.digit-count').count();
    assert(digitCountLabels === 0, `expected zero .digit-count labels, got ${digitCountLabels}`);

    // Verify given cell is locked against overwrite and erase
    const firstGiven = page.locator('.cell.given').nth(0);
    const originalGivenText = (await firstGiven.locator('.value').textContent())?.trim();
    await firstGiven.click();
    const replacementDigit = originalGivenText === '9' ? '8' : '9';
    await page.locator(`.digit[data-digit="${replacementDigit}"]`).click();
    assert(
      (await firstGiven.locator('.value').textContent())?.trim() === originalGivenText,
      'given cell was overwritten',
    );
    assert(await page.locator('#erase').isDisabled(), 'erase should stay disabled on a given cell');

    // Place digit 5 on first editable cell
    const firstEditable = page.locator('.cell:not(.given)').nth(0);
    const placedCellIndex = Number(await firstEditable.getAttribute('data-cell'));
    assert(Number.isInteger(placedCellIndex), 'missing data-cell on first editable cell');
    await firstEditable.click();
    await page.locator('.digit[data-digit="5"]').click();

    // Toggle Notes mode and add pencil marks 4 and 9 (bitmask 528) on second editable cell
    await page.locator('#notes').click();
    const secondEditable = page.locator('.cell:not(.given)').nth(1);
    const noteCellIndex = Number(await secondEditable.getAttribute('data-cell'));
    assert(Number.isInteger(noteCellIndex), 'missing data-cell on second editable cell');
    await secondEditable.click();
    await page.locator('.digit[data-digit="4"]').click();
    await page.locator('.digit[data-digit="9"]').click();

    await page.waitForTimeout(700);

    const storedBeforeReload = await page.evaluate(async () => {
      const data = await chrome.storage.local.get('hodoku:state:v1');
      return data['hodoku:state:v1'] ?? null;
    });
    assert(storedBeforeReload, 'no game state in chrome.storage.local');
    assert(storedBeforeReload.values[placedCellIndex] === 5, 'digit 5 was not stored');
    assert(
      storedBeforeReload.notes[noteCellIndex] === 528,
      `expected note bitmask 528 for digits 4 and 9, got ${storedBeforeReload.notes[noteCellIndex]}`,
    );

    // Reload and verify pencil marks 4 and 9 persist
    await page.reload();
    await page.waitForSelector('.cell', { timeout: 15000 });

    const noteCellAfter = page.locator(`.cell[data-cell="${noteCellIndex}"]`);
    const visibleNotes = await noteCellAfter.locator('.pencil span:not(.off)').allTextContents();
    assert(
      visibleNotes.join(',') === '4,9',
      `expected persisted pencil marks "4,9" after reload, got "${visibleNotes.join(',')}"`,
    );

    // Verify ArrowRight at right-edge cell (col 8) does not wrap into next row
    const edgeCell = 8;
    await page.locator(`.cell[data-cell="${edgeCell}"]`).click();
    await page.keyboard.press('ArrowRight');
    const selectedAfterArrow = await page
      .locator('.cell.selected')
      .getAttribute('data-cell');
    assert(
      Number(selectedAfterArrow) === edgeCell,
      `ArrowRight wrapped across row boundary: expected ${edgeCell}, got ${selectedAfterArrow}`,
    );

    // Verify inline confirm modal replaces window.confirm for New puzzle and closes on Escape
    await page.locator('#new-puzzle').click();
    await page.waitForSelector('#confirm-modal:not([hidden])', { timeout: 3000 });
    await page.keyboard.press('Escape');
    const confirmHiddenAfterEsc = await page.locator('#confirm-modal').isHidden();
    assert(confirmHiddenAfterEsc, 'confirm modal did not close on Escape');

    const levelOptions = await page.locator('#level option').count();
    assert(levelOptions === 5, `expected 5 levels, got ${levelOptions}`);

    assert(errors.length === 0, `console errors: ${errors.join(' | ')}`);

    console.log(
      `Smoke test passed: ${totalCells} cells (${givenCells} given, ${editableCells} editable), notes (4,9 -> 528) persisted across reload, row-edge nav & confirm modal verified.`,
    );
  } finally {
    await context.close();
  }
}

main().catch((error) => {
  console.error('Smoke test failed:', error);
  process.exit(1);
});
