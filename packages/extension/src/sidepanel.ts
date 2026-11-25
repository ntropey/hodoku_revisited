/*
 * Hodoku Revisited. GPL-3.0-or-later; see LICENSE.
 * Side panel controller. Connects the generator worker, persistence layer, DOM rendering
 * and game state logic into a unified fluid offline Sudoku board.
 */
import { cellName } from '@hodoku/core';
import { LINKS } from './links';
import {
  CELL_COUNT,
  GRID_SIZE,
  PEERS,
  clampLevel,
  createGame,
  digitBit,
  eraseCell,
  formatElapsed,
  hasProgress,
  isGiven,
  isSolved,
  levelName,
  moveSelection,
  placeDigit,
  toggleNote,
  totalFilledCount,
  wrongCells,
  type GameState,
} from './state';
import { loadGame, loadSettings, saveGame, saveSettings, type Settings } from './storage';
import type { PuzzleMeta, WorkerRequest, WorkerResponse } from './protocol';

function el<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`Hodoku Revisited: element not found: ${selector}`);
  return node;
}

const els = {
  app: el<HTMLDivElement>('.app'),
  timer: el<HTMLSpanElement>('#timer'),
  newPuzzle: el<HTMLButtonElement>('#new-puzzle'),
  level: el<HTMLSelectElement>('#level'),
  progress: el<HTMLSpanElement>('#progress'),
  board: el<HTMLDivElement>('#board'),
  notes: el<HTMLButtonElement>('#notes'),
  erase: el<HTMLButtonElement>('#erase'),
  check: el<HTMLButtonElement>('#check'),
  digits: el<HTMLDivElement>('#digits'),
  status: el<HTMLParagraphElement>('#status'),
  solvedModal: el<HTMLDivElement>('#solved-modal'),
  solvedLevel: el<HTMLParagraphElement>('#solved-level'),
  solvedTime: el<HTMLParagraphElement>('#solved-time'),
  solvedNew: el<HTMLButtonElement>('#solved-new'),
  solvedClose: el<HTMLButtonElement>('#solved-close'),
  confirmModal: el<HTMLDivElement>('#confirm-modal'),
  confirmTitle: el<HTMLHeadingElement>('#confirm-title'),
  confirmMessage: el<HTMLParagraphElement>('#confirm-message'),
  confirmCancel: el<HTMLButtonElement>('#confirm-cancel'),
  confirmOk: el<HTMLButtonElement>('#confirm-ok'),
  storeLinks: el<HTMLElement>('#store-links'),
  solvedLinks: el<HTMLElement>('#solved-links'),
};

let settings: Settings = { version: 1, level: 1 };
let game: GameState | null = null;
let worker: Worker | null = null;

let activeRequest = 0;
let generating = false;
let solvedShown = false;
let confirmResolver: ((confirmed: boolean) => void) | null = null;
let confirmInvoker: HTMLElement | null = null;
let solvedInvoker: HTMLElement | null = null;

let timerInterval: number | null = null;
let lastTick = 0;
let saveHandle: number | null = null;

async function init(): Promise<void> {
  settings = await loadSettings();
  buildLevelOptions();
  renderStoreLinks();
  bindEvents();
  startWorker();

  const saved = await loadGame();
  if (saved) {
    game = saved;
    solvedShown = isSolved(saved);
    els.level.value = String(game.meta.level);
    renderAll();
    if (!solvedShown) startTimer();
    setStatus('');
    return;
  }

  requestPuzzle(settings.level);
}

function buildLevelOptions(): void {
  const fragment = document.createDocumentFragment();
  for (let lv = 1; lv <= 5; lv++) {
    const opt = document.createElement('option');
    opt.value = String(lv);
    opt.textContent = levelName(lv);
    fragment.append(opt);
  }
  els.level.append(fragment);
  els.level.value = String(settings.level);
}

function storeLink(label: string, href: string): HTMLAnchorElement {
  const a = document.createElement('a');
  a.className = 'store-link';
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.textContent = label;
  return a;
}

function renderStoreLinks(): void {
  const list: Array<[string, string]> = [
    ['App Store', LINKS.ios],
    ['Google Play', LINKS.android],
    ['Microsoft Store', LINKS.windows],
  ];

  for (const container of [els.storeLinks, els.solvedLinks]) {
    container.replaceChildren(...list.map(([label, href]) => storeLink(label, href)));
  }
}

function startWorker(): void {
  try {
    worker = new Worker(chrome.runtime.getURL('worker.js'), { type: 'module' });
    worker.addEventListener('message', onWorkerMessage);
    worker.addEventListener('error', onWorkerError);
  } catch (error) {
    console.error('Hodoku Revisited: could not instantiate Worker.', error);
    setStatus('Puzzle engine unavailable. Check browser compatibility.', 'error');
  }
}

function onWorkerMessage(event: MessageEvent<WorkerResponse>): void {
  const response = event.data;
  if (!response || response.requestId !== activeRequest) return;
  if (response.type === 'error') {
    generating = false;
    setStatus(response.message, 'error');
    renderControls();
    return;
  }

  applyPuzzle(response.puzzle);
}

function onWorkerError(event: ErrorEvent): void {
  console.error('Hodoku Revisited: puzzle worker error:', event);
  generating = false;
  setStatus('The background generator hit an error.', 'error');
  renderControls();
}

function applyPuzzle(meta: PuzzleMeta): void {
  game = createGame(meta);
  settings.level = meta.level;
  void saveSettings(settings);

  generating = false;
  solvedShown = false;
  setStatus('');
  saveNow();
  renderAll();
  startTimer();
}

function requestPuzzle(level: number): void {
  if (!worker) {
    setStatus('Generator is unavailable.', 'error');
    return;
  }
  if (generating) return;

  generating = true;
  activeRequest += 1;
  setStatus('Generating puzzle…');
  renderControls();

  const lv = clampLevel(level);
  worker.postMessage({
    type: 'new-puzzle',
    requestId: activeRequest,
    level: lv,
  } satisfies WorkerRequest);
}

function syncPageInert(): void {
  els.app.inert = !els.solvedModal.hidden || !els.confirmModal.hidden;
}

function askConfirm(
  title: string,
  message: string,
  confirmLabel: string,
  invoker: HTMLElement | null = null,
): Promise<boolean> {
  if (confirmResolver) return Promise.resolve(false);
  confirmInvoker = invoker ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  els.confirmTitle.textContent = title;
  els.confirmMessage.textContent = message;
  els.confirmOk.textContent = confirmLabel;
  els.confirmModal.hidden = false;
  syncPageInert();
  els.confirmCancel.focus();
  return new Promise<boolean>((resolve) => {
    confirmResolver = resolve;
  });
}

function closeConfirmModal(confirmed: boolean): void {
  if (els.confirmModal.hidden) return;
  els.confirmModal.hidden = true;
  syncPageInert();
  const resolve = confirmResolver;
  const invoker = confirmInvoker;
  confirmResolver = null;
  confirmInvoker = null;
  if (!confirmed && invoker?.isConnected) invoker.focus();
  resolve?.(confirmed);
}

async function startNew(level: number): Promise<void> {
  if (generating || confirmResolver) return;
  if (game && hasProgress(game) && !isSolved(game)) {
    const ok = await askConfirm(
      'Start a new puzzle?',
      'Your current progress will be lost.',
      'New puzzle',
      els.newPuzzle,
    );
    if (!ok) return;
  }
  requestPuzzle(level);
}

async function onLevelChange(): Promise<void> {
  const next = clampLevel(Number(els.level.value));
  if (next === settings.level && !generating) return;

  if (game && hasProgress(game) && !isSolved(game)) {
    const ok = await askConfirm(
      'Change difficulty?',
      'Your current progress will be lost.',
      'Change level',
      els.level,
    );
    if (!ok) {
      els.level.value = String(game?.meta.level ?? settings.level);
      return;
    }
  }

  settings.level = next;
  await saveSettings(settings);
  requestPuzzle(next);
}

function setStatus(message: string, tone: 'info' | 'error' | 'good' = 'info'): void {
  els.status.textContent = message;
  els.status.className = `status ${tone}`;
}

function startTimer(): void {
  if (timerInterval !== null) return;
  lastTick = Date.now();
  timerInterval = window.setInterval(tick, 200);
}

function stopTimer(): void {
  if (timerInterval === null) return;
  window.clearInterval(timerInterval);
  timerInterval = null;
  lastTick = 0;
}

function commitElapsed(): void {
  if (!game || lastTick <= 0) return;
  const now = Date.now();
  game.elapsedMs += Math.max(0, now - lastTick);
  lastTick = now;
}

function tick(): void {
  if (!game || document.visibilityState !== 'visible') return;
  commitElapsed();
  updateTimerDisplay();
}

function updateTimerDisplay(): void {
  els.timer.textContent = formatElapsed(game?.elapsedMs ?? 0);
}

function saveSoon(): void {
  if (saveHandle !== null) return;
  saveHandle = window.setTimeout(() => {
    saveHandle = null;
    if (game) void saveGame(game);
  }, 350);
}

function saveNow(): void {
  if (saveHandle !== null) {
    window.clearTimeout(saveHandle);
    saveHandle = null;
  }
  if (game) void saveGame(game);
}

// RENDERING PIPELINE

function renderAll(): void {
  renderProgress();
  renderBoard();
  renderControls();
  renderDigits();
  updateTimerDisplay();
}

function renderProgress(): void {
  if (!game) {
    els.progress.textContent = '';
    return;
  }
  els.progress.textContent = `${totalFilledCount(game)} / ${CELL_COUNT}`;
}

function renderBoard(): void {
  if (!game) {
    els.board.replaceChildren();
    return;
  }

  const fragment = document.createDocumentFragment();
  const selected = game.selected;
  const peerSet = selected >= 0 ? new Set(PEERS[selected]) : new Set<number>();
  const selectedValue = selected >= 0 ? game.values[selected] : 0;
  const wrongSet = new Set(game.checked ? wrongCells(game) : []);

  for (let r = 0; r < GRID_SIZE; r++) {
    const rowEl = document.createElement('div');
    rowEl.setAttribute('role', 'row');

    for (let c = 0; c < GRID_SIZE; c++) {
      const i = r * GRID_SIZE + c;
      const given = isGiven(game.meta, i);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'cell';
      button.dataset.cell = String(i);
      button.setAttribute('role', 'gridcell');

      if (given) {
        button.classList.add('given');
        button.setAttribute('aria-readonly', 'true');
      }
      if (c === 2 || c === 5) button.classList.add('rb');
      if (r === 2 || r === 5) button.classList.add('bb');

      const value = game.values[i];
      let cellLabelText = `Cell ${cellName(i)}`;

      if (i === selected) {
        button.classList.add('selected');
        button.setAttribute('aria-selected', 'true');
      } else if (peerSet.has(i)) {
        button.classList.add('peer');
      }

      if (value > 0) {
        cellLabelText += given ? `, given ${value}` : `, digit ${value}`;
        if (selectedValue > 0 && value === selectedValue && i !== selected) {
          button.classList.add('same');
        }
        const span = document.createElement('span');
        span.className = 'value';
        span.textContent = String(value);
        button.append(span);
      } else {
        const mask = game.notes[i];
        if (mask !== 0) {
          const pencil = document.createElement('span');
          pencil.className = 'pencil';
          const activeNotes: number[] = [];
          for (let d = 1; d <= 9; d++) {
            const span = document.createElement('span');
            span.textContent = String(d);
            if ((mask & digitBit(d)) === 0) {
              span.className = 'off';
            } else {
              activeNotes.push(d);
            }
            pencil.append(span);
          }
          button.append(pencil);
          cellLabelText += `, notes ${activeNotes.join(' ')}`;
        } else {
          cellLabelText += ', empty';
        }
      }

      if (wrongSet.has(i)) {
        button.classList.add('wrong');
        cellLabelText += ', incorrect';
      }

      button.setAttribute('aria-label', cellLabelText);
      rowEl.append(button);
    }

    fragment.append(rowEl);
  }

  els.board.replaceChildren(fragment);
}

function renderControls(): void {
  const canEditSelected =
    !generating && !!game && game.selected >= 0 && !isGiven(game.meta, game.selected);
  els.newPuzzle.disabled = generating;
  els.level.disabled = generating;
  els.notes.disabled = generating || !game;
  els.erase.disabled = !canEditSelected;
  els.check.disabled = generating || !game;

  if (game) {
    els.notes.setAttribute('aria-pressed', String(game.notesMode));
    els.notes.className = game.notesMode ? 'active' : '';
  } else {
    els.notes.removeAttribute('aria-pressed');
    els.notes.className = '';
  }
}

function renderDigits(): void {
  if (!game) {
    els.digits.replaceChildren();
    return;
  }

  const fragment = document.createDocumentFragment();
  const selected = game.selected;
  const selectedValue = selected >= 0 ? game.values[selected] : 0;
  const selectedMask = selected >= 0 && selectedValue === 0 ? game.notes[selected] : 0;

  for (let d = 1; d <= 9; d++) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'digit';
    button.dataset.digit = String(d);
    if (selectedValue === d) {
      button.classList.add('present');
    } else if ((selectedMask & digitBit(d)) !== 0) {
      button.classList.add('noted');
    }

    const val = document.createElement('span');
    val.className = 'digit-value';
    val.textContent = String(d);

    button.append(val);
    button.setAttribute('aria-label', `Digit ${d}`);
    fragment.append(button);
  }

  els.digits.replaceChildren(fragment);
}

// INTERACTIONS AND MUTATIONS

function onBoardClick(event: MouseEvent): void {
  if (!game) return;
  const btn = (event.target as Element).closest<HTMLButtonElement>('.cell');
  if (!btn || !btn.dataset.cell) return;

  const cell = Number(btn.dataset.cell);
  game.selected = game.selected === cell ? -1 : cell;
  renderAll();
}

function onDigitClick(event: MouseEvent): void {
  if (!game) return;
  const btn = (event.target as Element).closest<HTMLButtonElement>('.digit');
  if (!btn || !btn.dataset.digit) return;

  const digit = Number(btn.dataset.digit);
  handleDigitInput(digit);
}

function handleDigitInput(digit: number): void {
  if (!game) return;
  const changed = game.notesMode ? toggleNote(game, digit) : placeDigit(game, digit);
  if (changed) afterMove();
}

function handleErase(): void {
  if (!game) return;
  const changed = eraseCell(game);
  if (changed) afterMove();
}

function handleNotesModeToggle(): void {
  if (!game) return;
  game.notesMode = !game.notesMode;
  renderControls();
}

function afterMove(): void {
  if (!game) return;
  saveSoon();
  renderAll();
  if (isSolved(game)) showSolved();
}

function checkMistakes(): void {
  if (!game) return;
  game.checked = true;
  const wrongs = wrongCells(game).length;
  if (wrongs === 0) {
    setStatus('No mistakes so far.', 'good');
  } else {
    setStatus(`${wrongs} mistake${wrongs === 1 ? '' : 's'} found.`, 'error');
  }
  renderBoard();
  saveSoon();
}

function showSolved(): void {
  if (!game || solvedShown) return;
  solvedShown = true;
  commitElapsed();
  stopTimer();
  saveNow();

  solvedInvoker = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  els.solvedLevel.textContent = levelName(game.meta.level);
  els.solvedTime.textContent = formatElapsed(game.elapsedMs);
  els.solvedModal.hidden = false;
  syncPageInert();
  els.solvedNew.focus();
}

function closeSolvedModal(restoreFocus = true): void {
  if (els.solvedModal.hidden) return;
  els.solvedModal.hidden = true;
  syncPageInert();
  const invoker = solvedInvoker;
  solvedInvoker = null;
  if (restoreFocus && invoker?.isConnected) invoker.focus();
}

function onGlobalKeydown(event: KeyboardEvent): void {
  if (!els.confirmModal.hidden) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeConfirmModal(false);
    }
    return;
  }

  if (!els.solvedModal.hidden) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeSolvedModal();
    }
    return;
  }

  if (!game) return;
  if (event.altKey || event.ctrlKey || event.metaKey) return;

  const tag = (event.target as Element | null)?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

  const key = event.key;
  const digit = Number(key);
  if (digit >= 1 && digit <= 9) {
    event.preventDefault();
    handleDigitInput(digit);
    return;
  }

  if (key === 'Backspace' || key === 'Delete') {
    event.preventDefault();
    handleErase();
    return;
  }

  if (key === 'n' || key === 'N') {
    event.preventDefault();
    handleNotesModeToggle();
    return;
  }

  if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown') {
    event.preventDefault();
    const next = moveSelection(game.selected, key);
    if (next >= 0) {
      game.selected = next;
      renderAll();
    }
    return;
  }
}

function bindEvents(): void {
  els.newPuzzle.addEventListener('click', () => void startNew(settings.level));
  els.level.addEventListener('change', onLevelChange);
  els.board.addEventListener('click', onBoardClick);
  els.digits.addEventListener('click', onDigitClick);
  els.notes.addEventListener('click', handleNotesModeToggle);
  els.erase.addEventListener('click', handleErase);
  els.check.addEventListener('click', checkMistakes);

  els.solvedNew.addEventListener('click', () => {
    closeSolvedModal(false);
    void startNew(settings.level);
  });
  els.solvedClose.addEventListener('click', () => closeSolvedModal());
  els.solvedModal.addEventListener('click', (event) => {
    if (event.target === els.solvedModal) closeSolvedModal();
  });

  els.confirmCancel.addEventListener('click', () => closeConfirmModal(false));
  els.confirmOk.addEventListener('click', () => closeConfirmModal(true));
  els.confirmModal.addEventListener('click', (event) => {
    if (event.target === els.confirmModal) closeConfirmModal(false);
  });

  window.addEventListener('keydown', onGlobalKeydown);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      commitElapsed();
      stopTimer();
      saveNow();
    } else {
      if (game && !solvedShown) startTimer();
    }
  });

  window.addEventListener('pagehide', () => {
    commitElapsed();
    stopTimer();
    saveNow();
  });
}

void init().catch((error) => {
  console.error('Hodoku Revisited: bootstrap failure:', error);
  setStatus('The extension failed to boot.', 'error');
});
