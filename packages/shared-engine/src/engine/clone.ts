import type { GameState } from '../types/gameState.js';

export function cloneGameState(state: GameState): GameState {
  return structuredClone(state);
}
