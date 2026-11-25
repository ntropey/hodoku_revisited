/*
 * Hodoku Revisited. GPL-3.0-or-later; see LICENSE.
 * Message contract between the side panel and its local puzzle worker.
 */

export interface PuzzleMeta {
  /** 81-char givens string ('1'-'9' for givens, '.' for empty). */
  puzzle: string;
  /** The unique solution, 81 digits (1..9). */
  solution: number[];
  level: number;
  score: number;
}

export interface NewPuzzleRequest {
  type: 'new-puzzle';
  requestId: number;
  level: number;
}

export type WorkerRequest = NewPuzzleRequest;

export interface PuzzleResponse {
  type: 'puzzle';
  requestId: number;
  puzzle: PuzzleMeta;
}

export interface WorkerError {
  type: 'error';
  requestId: number;
  message: string;
}

export type WorkerResponse = PuzzleResponse | WorkerError;
