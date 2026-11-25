/*
 * Hodoku Revisited. GPL-3.0-or-later; see LICENSE.
 * Local puzzle worker. Runs the offline generator away from the side panel so the board stays
 * responsive while a new puzzle is built. No network access of any kind.
 */
import { SudokuGenerator, SudokuSolver, generatePuzzle, seededRng } from '@hodoku/core';
import type { PuzzleMeta, WorkerRequest, WorkerResponse } from './protocol';

function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return 1;
  return Math.min(5, Math.max(1, Math.round(level)));
}

function hashSeed(text: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h || 1) >>> 0;
}

export function answer(request: WorkerRequest): WorkerResponse {
  try {
    const level = clampLevel(request.level);
    const seed = hashSeed(`hodoku-ext:v1:L${level}:${Date.now()}:${request.requestId}`);
    const generated =
      generatePuzzle(level, { rng: seededRng(seed) }) ??
      generatePuzzle(level);
    if (!generated) {
      throw new Error('Could not generate a puzzle for this difficulty.');
    }

    const work = generated.sudoku.clone();
    const solver = new SudokuSolver();
    solver.setSudoku(work);
    let solution: number[];
    if (solver.solve() && work.isSolved()) {
      solution = Array.from(work.values);
    } else {
      const fallback = generated.sudoku.clone();
      const count = new SudokuGenerator().getNumberOfSolutions(fallback);
      if (count !== 1) {
        throw new Error('Generated puzzle does not have a unique solution.');
      }
      solution = Array.from(fallback.solution);
    }

    const puzzle: PuzzleMeta = {
      puzzle: generated.puzzle,
      solution,
      level: generated.level,
      score: generated.score,
    };

    return { type: 'puzzle', requestId: request.requestId, puzzle };
  } catch (error) {
    return {
      type: 'error',
      requestId: request.requestId,
      message: error instanceof Error ? error.message : 'The puzzle generator failed.',
    };
  }
}

self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  if (!request || request.type !== 'new-puzzle') return;
  const response = answer(request);
  self.postMessage(response);
});
