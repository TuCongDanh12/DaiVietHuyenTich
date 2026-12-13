import type { CardInstance } from '../types/card.js';
import type { VisualEvent } from '../types/events.js';
import type { ChainLink, GameState } from '../types/gameState.js';

export interface EngineContext {
  state: GameState;
  events: VisualEvent[];
}

export interface ActivationParams {
  playerId: string;
  source: CardInstance;
  targetInstanceIds?: string[];
  tributeInstanceIds?: string[];
  discardInstanceIds?: string[];
  choice?: string;
}

export interface CardEffectHandler {
  canActivate?: (state: GameState, params: ActivationParams) => string | null;
  onActivate?: (ctx: EngineContext, params: ActivationParams, link?: ChainLink) => void;
  onSummon?: (ctx: EngineContext, card: CardInstance) => void;
  onFlip?: (ctx: EngineContext, card: CardInstance) => void;
  onDestroyEnemy?: (ctx: EngineContext, attacker: CardInstance, destroyed: CardInstance) => void;
  onDestroyed?: (ctx: EngineContext, card: CardInstance, reason: 'BATTLE' | 'EFFECT', destroyerId?: string) => void;
  onLeaveField?: (ctx: EngineContext, card: CardInstance) => void;
  onSendToGY?: (ctx: EngineContext, card: CardInstance) => void;
  onTributed?: (ctx: EngineContext, card: CardInstance) => void;
  onStandby?: (ctx: EngineContext, card: CardInstance) => void;
  onEndPhase?: (ctx: EngineContext, card: CardInstance) => void;
  onBeingAttacked?: (ctx: EngineContext, defender: CardInstance, attacker: CardInstance) => boolean;
  onAttackDeclare?: (ctx: EngineContext, attacker: CardInstance, target: CardInstance | null) => void;
  onDamageCalc?: (
    ctx: EngineContext,
    attacker: CardInstance,
    defender: CardInstance | null,
    atkBonusRef: { attackerBonus: number; defenderBonus: number },
  ) => void;
  onEquipAttack?: (
    ctx: EngineContext,
    equip: CardInstance,
    equipped: CardInstance,
    target: CardInstance | null,
    atkBonusRef: { attackerBonus: number },
  ) => void;
  onEquipDestroyEnemy?: (ctx: EngineContext, equip: CardInstance, equipped: CardInstance, destroyed: CardInstance) => void;
  onEquipEndPhase?: (ctx: EngineContext, equip: CardInstance, equipped: CardInstance) => void;
  onEquipBeingAttacked?: (ctx: EngineContext, equip: CardInstance, equipped: CardInstance, attacker: CardInstance) => void;
  onOpponentSummon?: (ctx: EngineContext, listenerCard: CardInstance, summonedCard: CardInstance) => void;
  onOpponentSpell?: (ctx: EngineContext, listenerCard: CardInstance, spellCard: CardInstance) => void;
  canSpecialSummonFromHand?: (state: GameState, card: CardInstance) => boolean;
  getTributeRequirement?: (state: GameState, card: CardInstance) => number;
  canUseCardAsDoubleTribute?: (state: GameState, tributeCard: CardInstance, targetCard: CardInstance) => boolean;
  canUseTrapOrQuick?: (state: GameState, card: CardInstance, playerId: string) => boolean;
  onDelayedEffect?: (ctx: EngineContext, delayedEffectKey: string, payload: Record<string, unknown>) => void;
}

const effectHandlers = new Map<string, CardEffectHandler>();

export function registerCardEffect(cardId: string, handler: CardEffectHandler): void {
  effectHandlers.set(cardId, handler);
}

export function getCardEffect(cardId: string): CardEffectHandler | undefined {
  return effectHandlers.get(cardId);
}

export function clearCardEffects(): void {
  effectHandlers.clear();
}

export function getRegisteredEffectCount(): number {
  return effectHandlers.size;
}
