import type { BattlePosition, CardInstance, ZoneType } from './card.js';
import type { VisualEvent } from './events.js';

export type Phase = 'DRAW' | 'STANDBY' | 'MAIN_1' | 'BATTLE' | 'MAIN_2' | 'END';

export interface ChainLink {
  linkNumber: number;
  playerId: string;
  sourceInstanceId: string;
  cardId: string;
  effectId: string;
  spellSpeed: 1 | 2 | 3;
  targetInstanceIds: string[];
  negated: boolean;
  meta?: Record<string, unknown>;
}

export type PromptType =
  | 'CHAIN_RESPONSE'
  | 'SELECT_TARGETS'
  | 'SELECT_TRIBUTES'
  | 'DISCARD_TO_HAND_LIMIT'
  | 'CHOICE'
  | 'BATTLE_REPLAY';

export interface PendingPrompt {
  type: PromptType;
  waitingPlayerId: string;
  timeoutAt: number;
  options: Record<string, unknown>;
}

export interface DuelLogEntry {
  id: string;
  turn: number;
  phase: Phase;
  playerId?: string;
  message: string;
  timestamp: number;
}

export interface DelayedEffect {
  id: string;
  triggerPhase: 'STANDBY' | 'END';
  triggerTurn: number;
  ownerId: string;
  sourceInstanceId: string;
  cardId: string;
  effectKey: string;
  targetInstanceId?: string;
  meta?: Record<string, unknown>;
}

export interface BattleContext {
  attackerInstanceId: string;
  targetInstanceId: string | null;
  replayPending: boolean;
  attackNegated?: boolean;
  redirectedTargetId?: string | null;
  lastDirectDamage?: number;
}

export interface PlayerState {
  playerId: string;
  displayName: string;
  lp: number;
  normalSummonsRemaining: number;
  deck: string[];
  extraDeck: string[];
  hand: string[];
  monsterZones: (string | null)[];
  spellTrapZones: (string | null)[];
  fieldZone: string | null;
  graveyard: string[];
  banished: string[];
  lockedMonsterSlots: Record<number, number>;
  usedOncePerTurnEffects: string[];
  usedOncePerDuelEffects: string[];
}

export interface GameState {
  matchId: string;
  turnNumber: number;
  activePlayerId: string;
  firstPlayerId: string;
  phase: Phase;
  players: Record<string, PlayerState>;
  playerOrder: [string, string];
  cards: Record<string, CardInstance>;
  chain: ChainLink[];
  chainPassCount: number;
  chainPriorityPlayerId: string | null;
  pendingPrompt: PendingPrompt | null;
  battleContext: BattleContext | null;
  delayedEffects: DelayedEffect[];
  trapsDisabledThisBattlePhase: boolean;
  opponentMonsterCountAtAttackDeclare: number | null;
  lastActionWindow?: {
    kind: 'SUMMON' | 'SPECIAL_SUMMON' | 'SPELL_TRAP' | 'ATTACK' | 'DAMAGE' | 'DESTROY_BY_BATTLE' | 'SEND_TO_GY' | 'EFFECT_DAMAGE';
    triggerPlayerId: string;
    relatedInstanceIds: string[];
    damageAmount?: number;
  } | null;
  winnerId: string | null;
  winReason: 'LP_ZERO' | 'DECK_OUT' | 'SURRENDER' | 'DISCONNECT' | null;
  log: DuelLogEntry[];
  rngSeed: number;
  nextIdCounter: number;
}

export interface HiddenCardStub {
  instanceId: string;
  hidden: true;
  ownerId: string;
  controllerId: string;
  zone: ZoneType;
  slotIndex?: number;
  position: BattlePosition;
}

export type VisibleOrHiddenCard = CardInstance | HiddenCardStub;

export interface SanitizedPlayerState {
  playerId: string;
  displayName: string;
  lp: number;
  normalSummonsRemaining: number;
  deckCount: number;
  extraDeckCount: number;
  deck?: string[];
  extraDeck?: string[];
  hand: string[];
  monsterZones: (string | null)[];
  spellTrapZones: (string | null)[];
  fieldZone: string | null;
  graveyard: string[];
  banished: string[];
  lockedMonsterSlots: Record<number, number>;
  usedOncePerTurnEffects: string[];
  usedOncePerDuelEffects: string[];
}

export interface SanitizedGameState {
  matchId: string;
  viewerId: string;
  turnNumber: number;
  activePlayerId: string;
  firstPlayerId: string;
  phase: Phase;
  players: Record<string, SanitizedPlayerState>;
  playerOrder: [string, string];
  cards: Record<string, VisibleOrHiddenCard>;
  chain: ChainLink[];
  chainPriorityPlayerId: string | null;
  pendingPrompt: PendingPrompt | null;
  battleContext: BattleContext | null;
  trapsDisabledThisBattlePhase: boolean;
  lastActionWindow?: GameState['lastActionWindow'];
  winnerId: string | null;
  winReason: 'LP_ZERO' | 'DECK_OUT' | 'SURRENDER' | 'DISCONNECT' | null;
  log: DuelLogEntry[];
}

export interface DispatchResult {
  nextState: GameState;
  events: VisualEvent[];
  error?: string;
}
