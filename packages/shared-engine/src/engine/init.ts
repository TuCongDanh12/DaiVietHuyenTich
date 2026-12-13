import type { CardInstance } from '../types/card.js';
import type { DuelLogEntry, GameState, PlayerState } from '../types/gameState.js';
import { getCardDef } from '../data/registry.js';
import { flipCoin, shuffleArray } from './rng.js';

export interface PlayerInitInput {
  playerId: string;
  displayName: string;
  mainDeck: readonly string[];
  extraDeck: readonly string[];
}

export interface CreateMatchInput {
  matchId: string;
  players: [PlayerInitInput, PlayerInitInput];
  firstPlayerId?: string;
  seed?: number;
  initialHandSize?: number;
}

export function allocateId(state: GameState, prefix: string): string {
  const id = `${prefix}_${state.nextIdCounter}`;
  state.nextIdCounter += 1;
  return id;
}

export function appendLog(
  state: GameState,
  message: string,
  playerId?: string,
): void {
  const entry: DuelLogEntry = {
    id: allocateId(state, 'log'),
    turn: state.turnNumber,
    phase: state.phase,
    playerId,
    message,
    timestamp: state.nextIdCounter,
  };
  state.log.push(entry);
}

function createCardInstance(
  instanceId: string,
  cardId: string,
  ownerId: string,
  zone: 'DECK' | 'EXTRA_DECK',
): CardInstance {
  const def = getCardDef(cardId);
  return {
    instanceId,
    cardId,
    ownerId,
    controllerId: ownerId,
    zone,
    position: zone === 'EXTRA_DECK' ? 'FACE_DOWN' : 'FACE_DOWN',
    turnPlacedOnField: 0,
    hasAttackedThisTurn: false,
    attacksRemaining: 0,
    hasChangedPositionThisTurn: false,
    isNegated: false,
    cannotAttackTurns: 0,
    cannotChangePosition: false,
    cannotBeTributed: false,
    piercing: def?.id === 'CHAR_004' || def?.id === 'CHAR_068' || def?.id === 'EXTRA_003',
    counters: {},
    attachedInstanceIds: [],
    modifiers: [],
  };
}

export function createMatch(input: CreateMatchInput): GameState {
  let seed = input.seed ?? 133742;
  const handSize = input.initialHandSize ?? 5;

  let firstPlayerId = input.firstPlayerId;
  if (!firstPlayerId) {
    const coin = flipCoin(seed);
    seed = coin.nextSeed;
    firstPlayerId = coin.result === 'HEADS' ? input.players[0].playerId : input.players[1].playerId;
  }

  const cards: Record<string, CardInstance> = {};
  const playerStates: Record<string, PlayerState> = {};
  let nextIdCounter = 1;

  for (const p of input.players) {
    const mainInstances: string[] = [];
    for (const cardId of p.mainDeck) {
      const instanceId = `c_${nextIdCounter++}`;
      cards[instanceId] = createCardInstance(instanceId, cardId, p.playerId, 'DECK');
      mainInstances.push(instanceId);
    }

    const { shuffled, nextSeed } = shuffleArray(mainInstances, seed);
    seed = nextSeed;

    const hand: string[] = [];
    const deck = [...shuffled];
    for (let i = 0; i < handSize; i++) {
      const top = deck.shift();
      if (top) {
        hand.push(top);
        const card = cards[top];
        if (card) {
          card.zone = 'HAND';
          card.position = 'FACE_UP';
        }
      }
    }

    const extraInstances: string[] = [];
    for (const cardId of p.extraDeck) {
      const instanceId = `c_${nextIdCounter++}`;
      cards[instanceId] = createCardInstance(instanceId, cardId, p.playerId, 'EXTRA_DECK');
      extraInstances.push(instanceId);
    }

    playerStates[p.playerId] = {
      playerId: p.playerId,
      displayName: p.displayName,
      lp: 8000,
      normalSummonsRemaining: p.playerId === firstPlayerId ? 1 : 0,
      deck,
      extraDeck: extraInstances,
      hand,
      monsterZones: [null, null, null, null, null],
      spellTrapZones: [null, null, null, null, null],
      fieldZone: null,
      graveyard: [],
      banished: [],
      lockedMonsterSlots: {},
      usedOncePerTurnEffects: [],
      usedOncePerDuelEffects: [],
    };
  }

  const state: GameState = {
    matchId: input.matchId,
    turnNumber: 1,
    activePlayerId: firstPlayerId,
    firstPlayerId,
    phase: 'MAIN_1',
    players: playerStates,
    playerOrder: [input.players[0].playerId, input.players[1].playerId],
    cards,
    chain: [],
    chainPassCount: 0,
    chainPriorityPlayerId: null,
    pendingPrompt: null,
    battleContext: null,
    delayedEffects: [],
    trapsDisabledThisBattlePhase: false,
    opponentMonsterCountAtAttackDeclare: null,
    lastActionWindow: null,
    winnerId: null,
    winReason: null,
    log: [],
    rngSeed: seed,
    nextIdCounter,
  };

  const firstPlayerName = playerStates[firstPlayerId]?.displayName ?? firstPlayerId;
  appendLog(state, `Trận đấu bắt đầu! ${firstPlayerName} đi trước (Lượt 1 - Main Phase 1).`, firstPlayerId);
  return state;
}
