/*
 * Hodoku Revisited. GPL-3.0-or-later; see LICENSE.
 * chrome.storage.local persistence. Every read and write is awaited; failures never break play.
 */
import { CELL_COUNT, clampLevel, type GameState } from './state';
import type { PuzzleMeta } from './protocol';

export const GAME_KEY = 'hodoku:state:v1';
export const SETTINGS_KEY = 'hodoku:settings:v1';

export interface Settings {
  version: 1;
  level: number;
}

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  level: 1,
};

function freshSettings(): Settings {
  return { version: 1, level: DEFAULT_SETTINGS.level };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isDigitArray(value: unknown, length: number, allowZero: boolean): value is number[] {
  if (!Array.isArray(value) || value.length !== length) return false;
  for (const item of value) {
    if (!Number.isInteger(item) || item < (allowZero ? 0 : 1) || item > 9) return false;
  }
  return true;
}

function isNoteMaskArray(value: unknown, length: number): value is number[] {
  if (!Array.isArray(value) || value.length !== length) return false;
  for (const item of value) {
    if (!Number.isInteger(item) || item < 0 || item > 0x3fe || (item & 1) !== 0) return false;
  }
  return true;
}

function isPuzzleString(value: unknown): value is string {
  if (typeof value !== 'string' || value.length !== CELL_COUNT) return false;
  for (let i = 0; i < CELL_COUNT; i++) {
    const ch = value[i];
    if (ch !== '.' && (ch < '1' || ch > '9')) return false;
  }
  return true;
}

function isPuzzleMeta(value: unknown): value is PuzzleMeta {
  if (!isRecord(value)) return false;
  if (!isPuzzleString(value.puzzle)) return false;
  if (!isDigitArray(value.solution, CELL_COUNT, false)) return false;
  const level = value.level;
  if (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > 5) return false;
  if (typeof value.score !== 'number' || !Number.isFinite(value.score)) return false;
  return true;
}

function restoreGame(value: unknown): GameState | null {
  if (!isRecord(value)) return null;
  if (!isPuzzleMeta(value.meta)) return null;
  if (!isDigitArray(value.values, CELL_COUNT, true)) return null;
  if (!isNoteMaskArray(value.notes, CELL_COUNT)) return null;

  for (let i = 0; i < CELL_COUNT; i++) {
    const ch = value.meta.puzzle[i];
    if (ch >= '1' && ch <= '9' && value.values[i] !== Number(ch)) {
      return null;
    }
  }

  const selected = value.selected;
  if (typeof selected !== 'number' || !Number.isInteger(selected) || selected < -1 || selected >= CELL_COUNT) {
    return null;
  }
  const notesMode = value.notesMode;
  const checked = value.checked;
  if (typeof notesMode !== 'boolean' || typeof checked !== 'boolean') return null;
  const elapsedMs = value.elapsedMs;
  if (typeof elapsedMs !== 'number' || !Number.isFinite(elapsedMs) || elapsedMs < 0) return null;

  return {
    meta: value.meta,
    values: value.values.slice(),
    notes: value.notes.slice(),
    selected,
    notesMode,
    elapsedMs,
    checked,
  };
}

function restoreSettings(value: unknown): Settings | null {
  if (!isRecord(value)) return null;
  const level = Number(value.level);
  if (!Number.isInteger(level)) return null;
  return { version: 1, level: clampLevel(level) };
}

export async function loadGame(): Promise<GameState | null> {
  try {
    const data = await chrome.storage.local.get(GAME_KEY);
    return restoreGame(data[GAME_KEY]);
  } catch {
    return null;
  }
}

export async function saveGame(game: GameState): Promise<boolean> {
  try {
    await chrome.storage.local.set({ [GAME_KEY]: game });
    return true;
  } catch {
    return false;
  }
}

export async function loadSettings(): Promise<Settings> {
  try {
    const data = await chrome.storage.local.get(SETTINGS_KEY);
    return restoreSettings(data[SETTINGS_KEY]) ?? freshSettings();
  } catch {
    return freshSettings();
  }
}

export async function saveSettings(settings: Settings): Promise<boolean> {
  try {
    await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
    return true;
  } catch {
    return false;
  }
}
