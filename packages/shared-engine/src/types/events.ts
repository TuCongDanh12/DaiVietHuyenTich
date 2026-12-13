import type { BattlePosition, ZoneType } from './card.js';
import type { Phase } from './gameState.js';

export type VisualEvent =
  | { type: 'GAME_STARTED'; firstPlayerId: string }
  | { type: 'TURN_CHANGED'; turnNumber: number; activePlayerId: string }
  | { type: 'PHASE_CHANGED'; phase: Phase; activePlayerId: string }
  | { type: 'CARD_DRAWN'; playerId: string; count: number; instanceIds?: string[] }
  | {
      type: 'CARD_SUMMONED';
      playerId: string;
      instanceId: string;
      cardId: string;
      slotIndex: number;
      position: BattlePosition;
      summonKind: 'NORMAL' | 'TRIBUTE' | 'SPECIAL' | 'FLIP' | 'FUSION';
    }
  | {
      type: 'CARD_SET';
      playerId: string;
      instanceId: string;
      zone: 'MONSTER_ZONE' | 'SPELL_TRAP_ZONE';
      slotIndex: number;
    }
  | { type: 'CARD_FLIPPED'; instanceId: string; cardId: string; newPosition: BattlePosition }
  | { type: 'CARD_POSITION_CHANGED'; instanceId: string; newPosition: BattlePosition }
  | { type: 'SPELL_ACTIVATED'; playerId: string; instanceId: string; cardId: string }
  | { type: 'TRAP_ACTIVATED'; playerId: string; instanceId: string; cardId: string }
  | { type: 'EFFECT_ACTIVATED'; playerId: string; instanceId: string; cardId: string; label: string }
  | { type: 'CHAIN_LINK_ADDED'; linkNumber: number; cardId: string; playerId: string; instanceId: string }
  | { type: 'CHAIN_RESOLVING'; linkCount: number }
  | { type: 'CHAIN_LINK_RESOLVED'; linkNumber: number; cardId: string }
  | { type: 'CHAIN_LINK_NEGATED'; linkNumber: number; cardId: string }
  | { type: 'ATTACK_DECLARED'; attackerInstanceId: string; targetInstanceId: string | null }
  | {
      type: 'DAMAGE_CALCULATED';
      attackerInstanceId: string;
      targetInstanceId: string | null;
      attackerAtk: number;
      targetStat: number;
      elementBonus: number;
      lpDamageToAttacker: number;
      lpDamageToDefender: number;
    }
  | { type: 'LP_CHANGED'; playerId: string; delta: number; newLp: number; reason: string }
  | { type: 'CARD_DESTROYED'; instanceId: string; cardId: string; reason: 'BATTLE' | 'EFFECT' }
  | { type: 'CARD_BANISHED'; instanceId: string; cardId: string }
  | { type: 'CARD_SENT_TO_GY'; instanceId: string; cardId: string; fromZone: ZoneType }
  | { type: 'CARD_RETURNED_TO_HAND'; instanceId: string; playerId: string }
  | { type: 'TOKEN_SPAWNED'; playerId: string; instanceId: string; name: string; slotIndex: number }
  | { type: 'COUNTER_CHANGED'; instanceId: string; counterName: string; delta: number; newValue: number }
  | { type: 'SLOT_LOCKED'; playerId: string; slotIndex: number; untilTurn: number }
  | { type: 'CONTROL_STOLEN'; instanceId: string; newControllerId: string }
  | { type: 'COIN_FLIPPED'; result: 'HEADS' | 'TAILS'; playerId: string }
  | { type: 'GAME_OVER'; winnerId: string; reason: 'LP_ZERO' | 'DECK_OUT' | 'SURRENDER' | 'DISCONNECT' };
