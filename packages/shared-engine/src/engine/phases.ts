import type { GameState, Phase } from '../types/gameState.js';
import { getCardDef } from '../data/registry.js';
import { getCardEffect, type EngineContext } from './effectRegistry.js';
import { appendLog } from './init.js';
import {
  destroyCard,
  drawCards,
  getEmptyMonsterSlot,
  getOpponentId,
  inflictDamage,
} from './primitives.js';
import { computeEffectiveStats, isCardFaceUp } from './stats.js';

export function getNextPhase(state: GameState): Phase {
  switch (state.phase) {
    case 'DRAW':
      return 'STANDBY';
    case 'STANDBY':
      return 'MAIN_1';
    case 'MAIN_1':
      // Turn 1 skips Battle Phase (and therefore goes directly to END)
      return state.turnNumber === 1 ? 'END' : 'BATTLE';
    case 'BATTLE':
      return 'MAIN_2';
    case 'MAIN_2':
      return 'END';
    case 'END':
      return 'DRAW';
  }
}

function runStandbyTriggers(ctx: EngineContext): void {
  const { state } = ctx;
  const activeId = state.activePlayerId;
  const activePlayer = state.players[activeId];
  if (!activePlayer) return;

  // 1. Face-up monsters on active player's field
  for (const mId of [...activePlayer.monsterZones]) {
    if (!mId) continue;
    const card = state.cards[mId];
    if (!card || !isCardFaceUp(card) || card.isNegated) continue;
    getCardEffect(card.cardId)?.onStandby?.(ctx, card);
  }

  // 2. Graveyard standby effects (e.g. CHAR_078 Mộc Tinh)
  for (const gyId of [...activePlayer.graveyard]) {
    const card = state.cards[gyId];
    if (!card) continue;
    getCardEffect(card.cardId)?.onStandby?.(ctx, card);
  }

  // 3. CHAR_089 Rắn Hổ Mây Khổng Lồ poison ticks on all monsters on field
  for (const pid of state.playerOrder) {
    const p = state.players[pid];
    if (!p) continue;
    for (const mId of [...p.monsterZones]) {
      if (!mId) continue;
      const card = state.cards[mId];
      if (!card) continue;
      if ((card.counters.ranHoMayPoison ?? 0) > 0) {
        card.modifiers.push({
          id: `poison_${state.nextIdCounter++}`,
          sourceInstanceId: card.instanceId,
          atkDelta: -600,
          defDelta: 0,
          expiresAt: 'PERMANENT',
        });
        const stats = computeEffectiveStats(state, card.instanceId);
        if (stats.atk <= 0) {
          destroyCard(ctx, card.instanceId, 'EFFECT');
        }
      }
    }
  }

  // 4. Delayed effects scheduled for STANDBY on this turn
  const remaining: typeof state.delayedEffects = [];
  for (const de of state.delayedEffects) {
    if (de.triggerPhase === 'STANDBY' && de.triggerTurn <= state.turnNumber && de.ownerId === activeId) {
      getCardEffect(de.cardId)?.onDelayedEffect?.(ctx, de.effectKey, {
        ...de.meta,
        ownerId: de.ownerId,
        targetInstanceId: de.targetInstanceId,
        sourceInstanceId: de.sourceInstanceId,
      });
    } else {
      remaining.push(de);
    }
  }
  state.delayedEffects = remaining;
}

function runEndPhaseCleanupAndTriggers(ctx: EngineContext): boolean {
  const { state } = ctx;
  const activeId = state.activePlayerId;
  const activePlayer = state.players[activeId];
  if (!activePlayer) return false;

  // 1. Face-up monsters & equips End Phase triggers (Hải Thượng Lãn Ông, Niêu Cơm Thạch Sanh)
  for (const mId of [...activePlayer.monsterZones]) {
    if (!mId) continue;
    const card = state.cards[mId];
    if (!card || !isCardFaceUp(card) || card.isNegated) continue;
    getCardEffect(card.cardId)?.onEndPhase?.(ctx, card);
    for (const eqId of [...card.attachedInstanceIds]) {
      const eq = state.cards[eqId];
      if (eq && isCardFaceUp(eq) && !eq.isNegated) {
        getCardEffect(eq.cardId)?.onEquipEndPhase?.(ctx, eq, card);
      }
    }
  }

  // 2. Field zone End Phase triggers (FIELD_005 Rừng Thiêng Nước Độc)
  for (const pid of state.playerOrder) {
    const fId = state.players[pid]?.fieldZone;
    if (!fId) continue;
    const fCard = state.cards[fId];
    if (fCard && isCardFaceUp(fCard) && !fCard.isNegated) {
      getCardEffect(fCard.cardId)?.onEndPhase?.(ctx, fCard);
    }
  }

  // 3. Delayed effects scheduled for END on this turn
  const remaining: typeof state.delayedEffects = [];
  for (const de of state.delayedEffects) {
    if (de.triggerPhase === 'END' && de.triggerTurn <= state.turnNumber) {
      if (de.effectKey === 'RETURN_CONTROL' && de.targetInstanceId) {
        const target = state.cards[de.targetInstanceId];
        const origOwnerId = typeof de.meta?.originalControllerId === 'string' ? de.meta.originalControllerId : de.ownerId;
        if (target && target.zone === 'MONSTER_ZONE' && target.controllerId !== origOwnerId) {
          const curCtrl = state.players[target.controllerId];
          const origCtrl = state.players[origOwnerId];
          const slot = getEmptyMonsterSlot(state, origOwnerId);
          if (curCtrl && origCtrl && slot !== null) {
            if (target.slotIndex !== undefined) curCtrl.monsterZones[target.slotIndex] = null;
            target.controllerId = origOwnerId;
            target.slotIndex = slot;
            origCtrl.monsterZones[slot] = target.instanceId;
            appendLog(state, `${getCardDef(target.cardId)?.name ?? target.cardId} trở về bên sân ${origCtrl.displayName}.`);
          }
        }
      } else if (de.effectKey === 'SO_TU_DESTROY' && de.targetInstanceId) {
        const target = state.cards[de.targetInstanceId];
        if (target && target.zone === 'MONSTER_ZONE') {
          appendLog(state, `Ấn Sổ Tử của Bắc Đẩu phát tác lên ${getCardDef(target.cardId)?.name ?? target.cardId}!`);
          destroyCard(ctx, target.instanceId, 'EFFECT');
        }
      } else if (de.effectKey === 'EXPIRE_AO_TANG_HINH' && de.targetInstanceId) {
        const equip = state.cards[de.targetInstanceId];
        if (equip && equip.zone === 'SPELL_TRAP_ZONE') {
          if (equip.equippedToInstanceId && state.cards[equip.equippedToInstanceId]) {
            state.cards[equip.equippedToInstanceId]!.cannotBeTargeted = false;
          }
          destroyCard(ctx, equip.instanceId, 'EFFECT');
        }
      } else {
        getCardEffect(de.cardId)?.onDelayedEffect?.(ctx, de.effectKey, {
          ...de.meta,
          ownerId: de.ownerId,
          targetInstanceId: de.targetInstanceId,
          sourceInstanceId: de.sourceInstanceId,
        });
      }
    } else {
      remaining.push(de);
    }
  }
  state.delayedEffects = remaining;

  // 4. Expire END_OF_TURN modifiers & negations
  for (const card of Object.values(state.cards)) {
    card.modifiers = card.modifiers.filter((m) => m.expiresAt !== 'END_OF_TURN');
    if (card.negatedUntilTurn !== undefined && card.negatedUntilTurn <= state.turnNumber) {
      card.isNegated = false;
      card.negatedUntilTurn = undefined;
    }
    if (card.cannotChangePositionTurns !== undefined && card.cannotChangePositionTurns > 0) {
      card.cannotChangePositionTurns -= 1;
      if (card.cannotChangePositionTurns <= 0) {
        card.cannotChangePosition = false;
      }
    }
    if (card.cannotAttackTurns > 0) {
      card.cannotAttackTurns -= 1;
    }
    card.cannotDirectAttack = false;
    card.protectionUsedThisTurn = false;
    card.battleDestroyImmuneUsedThisTurn = false;
    card.destroyedByEffectThisTurn = false;
  }

  state.trapsDisabledThisBattlePhase = false;

  // 5. Hand size limit (max 6)
  if (!state.winnerId && activePlayer.hand.length > 6) {
    const excess = activePlayer.hand.length - 6;
    state.pendingPrompt = {
      type: 'DISCARD_TO_HAND_LIMIT',
      waitingPlayerId: activeId,
      timeoutAt: 0,
      options: {
        requiredDiscardCount: excess,
      },
    };
    appendLog(state, `${activePlayer.displayName} có ${activePlayer.hand.length} lá trên tay — cần bỏ ${excess} lá xuống Âm Phủ.`, activeId);
    return true;
  }

  return false;
}

export function startNewTurn(ctx: EngineContext): void {
  const { state, events } = ctx;
  if (state.winnerId) return;

  const nextActiveId = getOpponentId(state, state.activePlayerId);
  state.turnNumber += 1;
  state.activePlayerId = nextActiveId;
  state.phase = 'DRAW';

  const nextPlayer = state.players[nextActiveId];
  if (!nextPlayer) return;

  nextPlayer.normalSummonsRemaining = 1;
  nextPlayer.usedOncePerTurnEffects = [];

  // Clean expired slot locks
  for (const [slotStr, untilTurn] of Object.entries(nextPlayer.lockedMonsterSlots)) {
    if (untilTurn < state.turnNumber) {
      delete nextPlayer.lockedMonsterSlots[Number(slotStr)];
    }
  }

  // Reset per-turn attack & position flags for next player's monsters
  for (const mId of nextPlayer.monsterZones) {
    if (!mId) continue;
    const c = state.cards[mId];
    if (c) {
      c.hasAttackedThisTurn = false;
      c.attacksRemaining = c.position === 'FACE_UP_ATK' ? 1 : 0;
      c.hasChangedPositionThisTurn = false;
    }
  }

  events.push({ type: 'TURN_CHANGED', turnNumber: state.turnNumber, activePlayerId: nextActiveId });
  events.push({ type: 'PHASE_CHANGED', phase: 'DRAW', activePlayerId: nextActiveId });
  appendLog(state, `--- Lượt ${state.turnNumber}: ${nextPlayer.displayName} ---`, nextActiveId);

  // DRAW Phase: draw 1 card (Turn 1 already started in MAIN_1 for first player)
  drawCards(ctx, nextActiveId, 1, false);
  // CHAR_059 Thúy Kiều + CHAR_060 Từ Hải: đầu lượt rút thêm 1 lá
  if (
    !state.winnerId &&
    nextPlayer.monsterZones.some((id) => id && state.cards[id]?.cardId === 'CHAR_059' && isCardFaceUp(state.cards[id]!) && !state.cards[id]!.isNegated) &&
    nextPlayer.monsterZones.some((id) => id && state.cards[id]?.cardId === 'CHAR_060' && isCardFaceUp(state.cards[id]!) && !state.cards[id]!.isNegated)
  ) {
    drawCards(ctx, nextActiveId, 1, true);
  }
}

export function advancePhase(ctx: EngineContext, playerId: string): string | null {
  const { state, events } = ctx;
  if (state.winnerId) return 'Trận đấu đã kết thúc.';
  if (state.activePlayerId !== playerId) return 'Không phải lượt của bạn.';
  if (state.pendingPrompt || state.chain.length > 0) return 'Đang chờ xử lý chuỗi hoặc lựa chọn.';

  const current = state.phase;
  if (current === 'END') {
    const waitingDiscard = runEndPhaseCleanupAndTriggers(ctx);
    if (waitingDiscard) return null;
    startNewTurn(ctx);
    return null;
  }

  const next = getNextPhase(state);
  state.phase = next;
  events.push({ type: 'PHASE_CHANGED', phase: next, activePlayerId: playerId });
  appendLog(state, `Chuyển sang giai đoạn ${next}.`, playerId);

  if (next === 'STANDBY') {
    runStandbyTriggers(ctx);
  } else if (next === 'END') {
    const waitingDiscard = runEndPhaseCleanupAndTriggers(ctx);
    if (!waitingDiscard && !state.winnerId) {
      // Auto-advance turn when advancing to END and no hand limit discard needed?
      // Better: let player stay in END or auto-advance if already at END.
      // Wait: if user clicks "End Turn" / advances out of MAIN_2 -> END, running end cleanup and passing turn immediately OR stopping at END?
      // Let's keep END as a brief phase or if advancing from END -> starts next turn, AND if entering END with hand <= 6, start new turn automatically if they clicked "End Turn", OR let's make END run cleanup & immediately start new turn unless DISCARD_TO_HAND_LIMIT prompt is open!
      startNewTurn(ctx);
    }
  }

  void inflictDamage;
  return null;
}
