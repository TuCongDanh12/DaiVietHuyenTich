import type { Alignment, CardInstance, ElementType } from '../types/card.js';
import type { GameState } from '../types/gameState.js';
import { getCardDef } from '../data/registry.js';

export interface EffectiveStats {
  atk: number;
  def: number;
  baseAtk: number;
  baseDef: number;
  element: ElementType | undefined;
  alignment: Alignment | undefined;
  isNegated: boolean;
  cannotAttack: boolean;
  cannotChangePosition: boolean;
  cannotBeTributed: boolean;
  cannotBeTargeted: boolean;
  cannotBeDestroyedByEffect: boolean;
  immuneToTraps: boolean;
  immuneToOpponentSpells: boolean;
  piercing: boolean;
  canDirectAttack: boolean;
  atkReducedImmune: boolean;
}

export type AuraContributor = (
  state: GameState,
  source: CardInstance,
  target: CardInstance,
  acc: EffectiveStats,
) => void;

const customAuraContributors = new Map<string, AuraContributor>();

export function registerAuraContributor(cardId: string, fn: AuraContributor): void {
  customAuraContributors.set(cardId, fn);
}

export function clearAuraContributors(): void {
  customAuraContributors.clear();
}

const ELEMENT_COUNTER_MAP: Partial<Record<ElementType, ElementType>> = {
  KIM: 'MOC',
  MOC: 'THO',
  THO: 'THUY',
  THUY: 'HOA',
  HOA: 'KIM',
};

export function getElementCombatBonus(
  attackerElement: ElementType | undefined,
  defenderElement: ElementType | undefined,
): number {
  if (!attackerElement || !defenderElement) return 0;
  if (ELEMENT_COUNTER_MAP[attackerElement] === defenderElement) {
    return 200;
  }
  if (
    (attackerElement === 'THAN' && defenderElement === 'MA') ||
    (attackerElement === 'MA' && defenderElement === 'THAN')
  ) {
    return 300;
  }
  return 0;
}

export function getEffectiveAlignment(card: CardInstance): Alignment | undefined {
  if (card.alignmentOverride) return card.alignmentOverride;
  if (card.tokenOverride) return card.tokenOverride.alignment;
  return getCardDef(card.cardId)?.alignment;
}

export function getEffectiveElement(card: CardInstance): ElementType | undefined {
  if (card.tokenOverride) return card.tokenOverride.element;
  return getCardDef(card.cardId)?.element;
}

export function isCardFaceUp(card: CardInstance): boolean {
  return card.position === 'FACE_UP_ATK' || card.position === 'FACE_UP_DEF' || card.position === 'FACE_UP';
}

export function hasControllerTag(card: CardInstance, tag: string): boolean {
  const def = getCardDef(card.cardId);
  return def ? def.tags.includes(tag) : false;
}

export function countFaceUpOnField(
  state: GameState,
  controllerId: string,
  predicate: (card: CardInstance) => boolean,
): number {
  const player = state.players[controllerId];
  if (!player) return 0;
  let count = 0;
  for (const id of player.monsterZones) {
    if (!id) continue;
    const c = state.cards[id];
    if (c && isCardFaceUp(c) && predicate(c)) count++;
  }
  return count;
}

export function hasFaceUpCardId(state: GameState, controllerId: string, cardId: string): boolean {
  return countFaceUpOnField(state, controllerId, (c) => c.cardId === cardId) > 0;
}

export function computeEffectiveStats(state: GameState, instanceId: string): EffectiveStats {
  const target = state.cards[instanceId];
  if (!target) {
    return {
      atk: 0,
      def: 0,
      baseAtk: 0,
      baseDef: 0,
      element: undefined,
      alignment: undefined,
      isNegated: false,
      cannotAttack: false,
      cannotChangePosition: false,
      cannotBeTributed: false,
      cannotBeTargeted: false,
      cannotBeDestroyedByEffect: false,
      immuneToTraps: false,
      immuneToOpponentSpells: false,
      piercing: false,
      canDirectAttack: false,
      atkReducedImmune: false,
    };
  }

  const def = getCardDef(target.cardId);
  const baseAtk = target.tokenOverride ? target.tokenOverride.atk : (def?.baseAtk ?? 0);
  const baseDef = target.tokenOverride ? target.tokenOverride.def : (def?.baseDef ?? 0);

  const acc: EffectiveStats = {
    atk: baseAtk,
    def: baseDef,
    baseAtk,
    baseDef,
    element: getEffectiveElement(target),
    alignment: getEffectiveAlignment(target),
    isNegated: target.isNegated,
    cannotAttack: target.cannotAttackTurns > 0,
    cannotChangePosition: target.cannotChangePosition || (target.cannotChangePositionTurns ?? 0) > 0,
    cannotBeTributed: target.cannotBeTributed,
    cannotBeTargeted: Boolean(target.cannotBeTargeted),
    cannotBeDestroyedByEffect: false,
    immuneToTraps: false,
    immuneToOpponentSpells: false,
    piercing: Boolean(target.piercing),
    canDirectAttack: false,
    atkReducedImmune: false,
  };

  // Pre-check aura-based immunity to ATK reduction (CHAR_006, CHAR_017, CHAR_057)
  if (target.cardId === 'CHAR_017' || target.cardId === 'CHAR_057') {
    if (!target.isNegated) acc.atkReducedImmune = true;
  }
  if (acc.alignment === 'THIEN' && hasFaceUpCardId(state, target.controllerId, 'CHAR_006')) {
    const tienDung = Object.values(state.cards).find(
      (c) =>
        c.zone === 'MONSTER_ZONE' &&
        c.controllerId === target.controllerId &&
        c.cardId === 'CHAR_006' &&
        isCardFaceUp(c) &&
        !c.isNegated,
    );
    if (tienDung) {
      acc.atkReducedImmune = true;
    }
  }

  // 1. Gather all face-up cards on field that could contribute auras
  for (const pid of state.playerOrder) {
    const p = state.players[pid];
    if (!p) continue;

    // Field zone aura
    if (p.fieldZone) {
      const fCard = state.cards[p.fieldZone];
      if (fCard && isCardFaceUp(fCard) && !fCard.isNegated) {
        const fn = customAuraContributors.get(fCard.cardId);
        if (fn) fn(state, fCard, target, acc);
      }
    }

    // Face-up monsters on field
    for (const mId of p.monsterZones) {
      if (!mId) continue;
      const mCard = state.cards[mId];
      if (mCard && isCardFaceUp(mCard) && !mCard.isNegated) {
        const fn = customAuraContributors.get(mCard.cardId);
        if (fn) fn(state, mCard, target, acc);
      }
    }

    // Face-up continuous spells/traps (skip EQUIP here since they apply via attachedInstanceIds below)
    for (const stId of p.spellTrapZones) {
      if (!stId) continue;
      const stCard = state.cards[stId];
      if (stCard && isCardFaceUp(stCard) && !stCard.isNegated) {
        const stDef = getCardDef(stCard.cardId);
        if (stDef?.subType === 'EQUIP') continue;
        const fn = customAuraContributors.get(stCard.cardId);
        if (fn) fn(state, stCard, target, acc);
      }
    }
  }

  // 2. Equipped / Attached cards
  for (const attId of target.attachedInstanceIds) {
    const attCard = state.cards[attId];
    if (!attCard || attCard.isNegated) continue;
    if (attCard.zone === 'SPELL_TRAP_ZONE' && isCardFaceUp(attCard)) {
      const fn = customAuraContributors.get(attCard.cardId);
      if (fn) fn(state, attCard, target, acc);
    } else if (attCard.cardId !== 'CHAR_079' && attCard.equippedToInstanceId === target.instanceId) {
      // Chằn Tinh swallowed monster gives +500 ATK
      acc.atk += 500;
    }
  }

  // 3. Modifiers on CardInstance
  for (const mod of target.modifiers) {
    if (mod.atkDelta < 0 && acc.atkReducedImmune) {
      continue;
    }
    acc.atk += mod.atkDelta;
    acc.def += mod.defDelta;
  }

  // Ensure ATK/DEF never < 0
  acc.atk = Math.max(0, acc.atk);
  acc.def = Math.max(0, acc.def);

  return acc;
}
