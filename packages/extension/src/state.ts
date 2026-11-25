/*
 * Hodoku Revisited. GPL-3.0-or-later; see LICENSE.
 * Pure game state for the side panel: values, pencil marks, selection, timer.
 *
 * Nothing here touches the DOM or Chrome, so the rules stay testable and the side panel can
 * rebuild its view from this state at any time.
 */
import { DEFAULT_DIFFICULTY_LEVELS, tables } from '@hodoku/core';
import type { PuzzleMeta } from './protocol';

export const CELL_COUNT = tables.LENGTH;
export const GRID_SIZE = tables.UNITS;
export const PEERS: readonly (readonly number[])[] = tables.BUDDIES.map((b) => [...b.values()]);

export interface GameState {
  meta: PuzzleMeta;
  /** Current digits on the board, 81 entries, 0 for empty (givens hold 1..9). */
  values: number[];
  /** Pencil marks, one bitmask per cell (bit d = digit d, 0..0x3fe, bit 0 unused). */
  notes: number[];
  selected: number;
  notesMode: boolean;
  /** Milliseconds spent on this puzzle with the panel visible. */
  elapsedMs: number;
  /** True after the player asked for a mistake check. */
  checked: boolean;
}

export const LEVEL_NAMES: readonly string[] = DEFAULT_DIFFICULTY_LEVELS.map((lv) =>
  lv.ordinal === 0 ? '' : lv.type.charAt(0) + lv.type.slice(1).toLowerCase(),
);

export function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return 1;
  return Math.min(5, Math.max(1, Math.round(level)));
}

export function levelName(level: number): string {
  return LEVEL_NAMES[clampLevel(level)] ?? 'Easy';
}

export function digitBit(digit: number): number {
  return 1 << digit;
}

export function maskToDigits(mask: number): number[] {
  const out: number[] = [];
  for (let d = 1; d <= 9; d++) {
    if ((mask & (1 << d)) !== 0) out.push(d);
  }
  return out;
}

export function isGiven(meta: PuzzleMeta, cell: number): boolean {
  const ch = meta.puzzle[cell];
  return ch >= '1' && ch <= '9';
}

export function createGame(meta: PuzzleMeta): GameState {
  const values = new Array<number>(CELL_COUNT).fill(0);
  for (let i = 0; i < CELL_COUNT; i++) {
    const ch = meta.puzzle[i];
    if (ch >= '1' && ch <= '9') values[i] = Number(ch);
  }
  return {
    meta,
    values,
    notes: new Array<number>(CELL_COUNT).fill(0),
    selected: -1,
    notesMode: false,
    elapsedMs: 0,
    checked: false,
  };
}

/** How many non-given cells hold a user-entered digit. */
export function userFilledCount(game: GameState): number {
  let total = 0;
  for (let i = 0; i < CELL_COUNT; i++) {
    if (!isGiven(game.meta, i) && game.values[i] > 0) total++;
  }
  return total;
}

/** How many cells in total (givens + user digits) hold a digit. */
export function totalFilledCount(game: GameState): number {
  let total = 0;
  for (let i = 0; i < CELL_COUNT; i++) {
    if (game.values[i] > 0) total++;
  }
  return total;
}

/** True when the player has entered at least one digit or pencil note. */
export function hasProgress(game: GameState): boolean {
  if (userFilledCount(game) > 0) return true;
  for (let i = 0; i < CELL_COUNT; i++) {
    if (game.notes[i] !== 0) return true;
  }
  return false;
}

/** The editable cells whose digit differs from the solution. */
export function wrongCells(game: GameState): number[] {
  const out: number[] = [];
  for (let i = 0; i < CELL_COUNT; i++) {
    if (isGiven(game.meta, i)) continue;
    const value = game.values[i];
    if (value > 0 && value !== game.meta.solution[i]) out.push(i);
  }
  return out;
}

/** True when every cell holds its solution digit. */
export function isSolved(game: GameState): boolean {
  for (let i = 0; i < CELL_COUNT; i++) {
    if (game.values[i] !== game.meta.solution[i]) return false;
  }
  return true;
}

export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Write a digit into the selected cell. Given cells are locked. Entering the same digit clears
 * the cell. Pencil marks of the cell are dropped, and the digit disappears from the notes of
 * every peer cell in the same row, column, or 3x3 box.
 */
export function placeDigit(game: GameState, digit: number): boolean {
  const cell = game.selected;
  if (cell < 0 || cell >= CELL_COUNT || isGiven(game.meta, cell)) return false;
  if (digit < 1 || digit > 9) return false;
  if (game.values[cell] === digit) {
    game.values[cell] = 0;
    return true;
  }
  game.values[cell] = digit;
  game.notes[cell] = 0;
  const bit = digitBit(digit);
  for (const peer of PEERS[cell]) game.notes[peer] &= ~bit;
  return true;
}

/** Toggle a pencil mark in the selected editable empty cell. */
export function toggleNote(game: GameState, digit: number): boolean {
  const cell = game.selected;
  if (cell < 0 || cell >= CELL_COUNT || isGiven(game.meta, cell)) return false;
  if (game.values[cell] !== 0) return false;
  if (digit < 1 || digit > 9) return false;
  game.notes[cell] ^= digitBit(digit);
  return true;
}

/** Clear the digit of the selected editable cell, or its pencil marks when it has no digit. */
export function eraseCell(game: GameState): boolean {
  const cell = game.selected;
  if (cell < 0 || cell >= CELL_COUNT || isGiven(game.meta, cell)) return false;
  if (game.values[cell] === 0 && game.notes[cell] === 0) return false;
  game.values[cell] = 0;
  game.notes[cell] = 0;
  return true;
}

/**
 * The cell an arrow key moves to, or -1 when at the grid or row boundary. Horizontal moves stop
 * at row boundaries instead of wrapping into adjacent rows.
 */
export function moveSelection(
  selected: number,
  key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown',
): number {
  if (selected < 0 || selected >= CELL_COUNT) return 0;

  const row = Math.floor(selected / GRID_SIZE);
  const col = selected % GRID_SIZE;

  if (key === 'ArrowLeft') return col > 0 ? selected - 1 : -1;
  if (key === 'ArrowRight') return col < GRID_SIZE - 1 ? selected + 1 : -1;
  if (key === 'ArrowUp') return row > 0 ? selected - GRID_SIZE : -1;
  return row < GRID_SIZE - 1 ? selected + GRID_SIZE : -1;
}
