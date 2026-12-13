import type { GameAction } from '../types/actions.js';
import type { CardInstance } from '../types/card.js';
import type { VisualEvent } from '../types/events.js';
import type { DispatchResult, GameState } from '../types/gameState.js';
import { getCardDef } from '../data/registry.js';
import {
  canActivateInResponse,
  getCardSpellSpeed,
  openResponseWindow,
  passChainPriority,
  pushChainLink,
} from './chain.js';
import { cloneGameState } from './clone.js';
import { canDeclareAttack, declareAttack, resolveDamageStep } from './combat.js';
import { getCardEffect, type EngineContext } from './effectRegistry.js';
import { appendLog } from './init.js';
import { advancePhase, startNewTurn } from './phases.js';
import {
  addCounter,
  checkWinCondition,
  detachCardFromZone,
  discardCards,
  getEmptyMonsterSlot,
  getEmptySpellTrapSlot,
  getOpponentId,
  inflictDamage,
  notifyOpponentSummonAuras,
  sendToGraveyard,
} from './primitives.js';
import { computeEffectiveStats, hasFaceUpCardId, isCardFaceUp } from './stats.js';

export function getRequiredTributes(state: GameState, card: CardInstance, playerId: string): number {
  const def = getCardDef(card.cardId);
  if (!def || def.level === undefined) return 0;

  const handler = getCardEffect(card.cardId);
  if (handler?.getTributeRequirement) {
    return handler.getTributeRequirement(state, card);
  }

  let required = 0;
  if (def.level >= 9) required = 3;
  else if (def.level >= 7) required = 2;
  else if (def.level >= 5) required = 1;

  // FIELD_004 Kinh Thành Thăng Long: giảm 1 hiến tế cho bài ANH_HUNG 5-6 sao
  if (def.level >= 5 && def.level <= 6 && def.tags.includes('ANH_HUNG')) {
    const hasKinhThanh = state.playerOrder.some((pid) => {
      const fId = state.players[pid]?.fieldZone;
      if (!fId) return false;
      const fc = state.cards[fId];
      return fc && fc.cardId === 'FIELD_004' && isCardFaceUp(fc) && !fc.isNegated;
    });
    if (hasKinhThanh) {
      required = Math.max(0, required - 1);
    }
  }

  void playerId;
  return required;
}

function validateTributes(
  state: GameState,
  playerId: string,
  targetCard: CardInstance,
  tributeIds: string[],
): string | null {
  const required = getRequiredTributes(state, targetCard, playerId);
  if (required === 0) {
    return tributeIds.length === 0 ? null : 'Lá bài này không cần hiến tế.';
  }

  let totalTributeValue = 0;
  const seen = new Set<string>();
  const tributeCards: CardInstance[] = [];
  for (const tid of tributeIds) {
    if (seen.has(tid)) return 'Không thể hiến tế cùng một lá bài hai lần.';
    seen.add(tid);

    const tCard = state.cards[tid];
    if (!tCard || tCard.zone !== 'MONSTER_ZONE' || tCard.controllerId !== playerId) {
      return 'Vật hiến tế phải là Nhân vật trên sân của bạn.';
    }
    const tStats = computeEffectiveStats(state, tid);
    if (tStats.cannotBeTributed) {
      return `${getCardDef(tCard.cardId)?.name ?? 'Nhân vật'} đang bị khóa hiến tế.`;
    }

    tributeCards.push(tCard);
    const tHandler = getCardEffect(tCard.cardId);
    const isDouble = tHandler?.canUseCardAsDoubleTribute?.(state, tCard, targetCard) ?? false;
    totalTributeValue += isDouble ? 2 : 1;
  }

  if (targetCard.cardId === 'CHAR_001' && tributeCards.length === 2) {
    const els = tributeCards.map((c) => computeEffectiveStats(state, c.instanceId).element);
    const hasThuy = els.includes('THUY');
    const hasThan = els.includes('THAN');
    if (hasThuy && hasThan) {
      return null;
    }
    return 'Lạc Long Quân cần 3 hiến tế (hoặc đúng 1 THUY + 1 THAN).';
  }

  if (totalTributeValue < required) {
    return `Cần ${required} vật hiến tế (đã chọn tương đương ${totalTributeValue}).`;
  }
  return null;
}

function fail(state: GameState, error: string): DispatchResult {
  return { nextState: state, events: [], error };
}

export function dispatch(inputState: GameState, action: GameAction): DispatchResult {
  const state = cloneGameState(inputState);
  const events: VisualEvent[] = [];
  const ctx: EngineContext = { state, events };

  if (state.winnerId) {
    return fail(inputState, 'Trận đấu đã kết thúc.');
  }

  // SURRENDER is always allowed
  if (action.type === 'SURRENDER') {
    const oppId = getOpponentId(state, action.playerId);
    state.winnerId = oppId;
    state.winReason = 'SURRENDER';
    events.push({ type: 'GAME_OVER', winnerId: oppId, reason: 'SURRENDER' });
    appendLog(state, `${state.players[action.playerId]?.displayName ?? action.playerId} đầu hàng!`, action.playerId);
    return { nextState: state, events };
  }

  // Handle Pending Prompts first
  if (state.pendingPrompt) {
    const prompt = state.pendingPrompt;
    if (prompt.waitingPlayerId !== action.playerId) {
      return fail(inputState, 'Đang chờ đối thủ phản hồi.');
    }

    if (prompt.type === 'CHAIN_RESPONSE') {
      if (action.type === 'CHAIN_PASS') {
        passChainPriority(ctx, action.playerId);
        checkWinCondition(state, ctx);
        return { nextState: state, events };
      }
      if (action.type === 'ACTIVATE_TRAP' || action.type === 'ACTIVATE_SPELL' || action.type === 'ACTIVATE_EFFECT') {
        // Handled below as chain response
      } else {
        return fail(inputState, 'Đang trong cửa sổ phản kích chuỗi (Chain), hãy kích hoạt bài tốc độ 2/3 hoặc Bỏ qua.');
      }
    } else if (prompt.type === 'DISCARD_TO_HAND_LIMIT') {
      if (action.type !== 'RESPOND_PROMPT') {
        return fail(inputState, 'Cần bỏ bài cho đủ giới hạn 6 lá trên tay.');
      }
      const required = Number(prompt.options.requiredDiscardCount ?? 0);
      const selected = action.selectedIds ?? [];
      if (selected.length !== required) {
        return fail(inputState, `Phải chọn đúng ${required} lá trên tay để bỏ.`);
      }
      const player = state.players[action.playerId];
      if (!player || selected.some((id) => !player.hand.includes(id))) {
        return fail(inputState, 'Lá bài chọn bỏ không hợp lệ.');
      }
      discardCards(ctx, action.playerId, selected);
      state.pendingPrompt = null;
      startNewTurn(ctx);
      return { nextState: state, events };
    } else if (prompt.type === 'BATTLE_REPLAY') {
      if (action.type !== 'BATTLE_REPLAY_CHOICE') {
        return fail(inputState, 'Hãy chọn lại mục tiêu tấn công hoặc hủy đòn.');
      }
      const bc = state.battleContext;
      state.pendingPrompt = null;
      if (!bc || action.targetInstanceId === 'CANCEL') {
        state.battleContext = null;
        state.opponentMonsterCountAtAttackDeclare = null;
        appendLog(state, 'Đã hủy đòn tấn công trong Battle Replay.', action.playerId);
        return { nextState: state, events };
      }
      bc.replayPending = false;
      bc.targetInstanceId = action.targetInstanceId;
      resolveDamageStep(ctx);
      checkWinCondition(state, ctx);
      return { nextState: state, events };
    }
  }

  // Main Phase actions
  const isMainPhase = state.phase === 'MAIN_1' || state.phase === 'MAIN_2';

  switch (action.type) {
    case 'ADVANCE_PHASE': {
      const err = advancePhase(ctx, action.playerId);
      if (err) return fail(inputState, err);
      checkWinCondition(state, ctx);
      return { nextState: state, events };
    }

    case 'END_TURN': {
      if (state.activePlayerId !== action.playerId) {
        return fail(inputState, 'Không phải lượt của bạn.');
      }
      if (state.pendingPrompt || state.chain.length > 0) {
        return fail(inputState, 'Đang chờ xử lý chuỗi hoặc lựa chọn.');
      }
      const startTurn = state.turnNumber;
      let safety = 0;
      while (
        state.turnNumber === startTurn &&
        state.activePlayerId === action.playerId &&
        !state.winnerId &&
        !state.pendingPrompt &&
        safety < 8
      ) {
        const err = advancePhase(ctx, action.playerId);
        if (err) return fail(inputState, err);
        safety++;
      }
      checkWinCondition(state, ctx);
      return { nextState: state, events };
    }

    case 'NORMAL_SUMMON':
    case 'SET_MONSTER': {
      if (state.activePlayerId !== action.playerId || !isMainPhase) {
        return fail(inputState, 'Chỉ được triệu hồi thường trong Main Phase của lượt mình.');
      }
      const player = state.players[action.playerId];
      if (!player || player.normalSummonsRemaining <= 0) {
        return fail(inputState, 'Bạn đã hết lượt Triệu hồi Thường trong lượt này.');
      }
      const card = state.cards[action.instanceId];
      const def = card ? getCardDef(card.cardId) : undefined;
      if (!card || !def || card.zone !== 'HAND' || card.controllerId !== action.playerId) {
        return fail(inputState, 'Lá bài không nằm trên tay bạn.');
      }
      if (def.category !== 'CHARACTER') {
        return fail(inputState, 'Chỉ Nhân vật mới có thể Triệu hồi Thường.');
      }

      const tributeIds = action.tributeInstanceIds ?? [];
      const tribErr = validateTributes(state, action.playerId, card, tributeIds);
      if (tribErr) return fail(inputState, tribErr);

      // Tribute first so slots open up!
      for (const tid of tributeIds) {
        const tCard = state.cards[tid];
        if (tCard) {
          sendToGraveyard(ctx, tid);
          getCardEffect(tCard.cardId)?.onTributed?.(ctx, tCard);
        }
      }

      const slot = getEmptyMonsterSlot(state, action.playerId, action.slotIndex);
      if (slot === null) {
        return fail(inputState, 'Không còn ô Nhân vật trống (hoặc ô đã bị khóa).');
      }

      player.normalSummonsRemaining -= 1;
      detachCardFromZone(state, card);
      card.zone = 'MONSTER_ZONE';
      card.slotIndex = slot;
      card.controllerId = action.playerId;
      card.turnPlacedOnField = state.turnNumber;
      card.hasAttackedThisTurn = false;
      card.hasChangedPositionThisTurn = false;

      if (action.type === 'SET_MONSTER') {
        card.position = 'FACE_DOWN_DEF';
        card.attacksRemaining = 0;
        player.monsterZones[slot] = card.instanceId;
        events.push({
          type: 'CARD_SET',
          playerId: action.playerId,
          instanceId: card.instanceId,
          zone: 'MONSTER_ZONE',
          slotIndex: slot,
        });
        appendLog(state, `${player.displayName} đặt úp 1 Nhân vật ở thế Thủ.`, action.playerId);
      } else {
        card.position = 'FACE_UP_ATK';
        card.attacksRemaining = 1;
        player.monsterZones[slot] = card.instanceId;
        events.push({
          type: 'CARD_SUMMONED',
          playerId: action.playerId,
          instanceId: card.instanceId,
          cardId: card.cardId,
          slotIndex: slot,
          position: 'FACE_UP_ATK',
          summonKind: tributeIds.length > 0 ? 'TRIBUTE' : 'NORMAL',
        });
        appendLog(state, `${player.displayName} triệu hồi ${def.name}!`, action.playerId);

        // SPELL_009 Trống Đồng Đông Sơn counter
        if (def.alignment === 'THIEN') {
          for (const stId of player.spellTrapZones) {
            if (!stId) continue;
            const st = state.cards[stId];
            if (st && st.cardId === 'SPELL_009' && isCardFaceUp(st) && !st.isNegated) {
              addCounter(ctx, st.instanceId, 'amVang', 1);
            }
          }
        }

        const handler = getCardEffect(card.cardId);
        if (handler?.onSummon && !card.isNegated) {
          handler.onSummon(ctx, card);
        }

        notifyOpponentSummonAuras(ctx, action.playerId, card);
        state.lastActionWindow = {
          kind: 'SUMMON',
          triggerPlayerId: action.playerId,
          relatedInstanceIds: [card.instanceId],
        };
        openResponseWindow(ctx, getOpponentId(state, action.playerId));
      }

      checkWinCondition(state, ctx);
      return { nextState: state, events };
    }

    case 'FLIP_SUMMON': {
      if (state.activePlayerId !== action.playerId || !isMainPhase) {
        return fail(inputState, 'Chỉ được Lật Triệu hồi trong Main Phase của lượt mình.');
      }
      const card = state.cards[action.instanceId];
      if (!card || card.zone !== 'MONSTER_ZONE' || card.controllerId !== action.playerId) {
        return fail(inputState, 'Nhân vật không hợp lệ.');
      }
      if (card.position !== 'FACE_DOWN_DEF') {
        return fail(inputState, 'Chỉ có thể Lật Triệu hồi bài đang úp.');
      }
      if (card.turnPlacedOnField >= state.turnNumber) {
        return fail(inputState, 'Không thể lật bài vừa đặt trong cùng lượt.');
      }
      if (computeEffectiveStats(state, card.instanceId).cannotChangePosition) {
        return fail(inputState, 'Nhân vật đang bị khóa đổi tư thế.');
      }

      card.position = 'FACE_UP_ATK';
      card.attacksRemaining = 1;
      card.hasChangedPositionThisTurn = true;
      events.push({
        type: 'CARD_FLIPPED',
        instanceId: card.instanceId,
        cardId: card.cardId,
        newPosition: 'FACE_UP_ATK',
      });
      events.push({
        type: 'CARD_SUMMONED',
        playerId: action.playerId,
        instanceId: card.instanceId,
        cardId: card.cardId,
        slotIndex: card.slotIndex ?? 0,
        position: 'FACE_UP_ATK',
        summonKind: 'FLIP',
      });

      const handler = getCardEffect(card.cardId);
      if (!card.isNegated) {
        handler?.onFlip?.(ctx, card);
        handler?.onSummon?.(ctx, card);
      }

      state.lastActionWindow = {
        kind: 'SUMMON',
        triggerPlayerId: action.playerId,
        relatedInstanceIds: [card.instanceId],
      };
      openResponseWindow(ctx, getOpponentId(state, action.playerId));
      checkWinCondition(state, ctx);
      return { nextState: state, events };
    }

    case 'CHANGE_POSITION': {
      if (state.activePlayerId !== action.playerId || !isMainPhase) {
        return fail(inputState, 'Chỉ được đổi tư thế trong Main Phase của lượt mình.');
      }
      const card = state.cards[action.instanceId];
      if (!card || card.zone !== 'MONSTER_ZONE' || card.controllerId !== action.playerId) {
        return fail(inputState, 'Nhân vật không hợp lệ.');
      }
      if (card.position === 'FACE_DOWN_DEF') {
        return fail(inputState, 'Hãy dùng Lật Triệu hồi để lật bài úp.');
      }
      if (card.turnPlacedOnField >= state.turnNumber) {
        return fail(inputState, 'Không thể đổi tư thế nhân vật vừa ra sân trong lượt này.');
      }
      if (card.hasAttackedThisTurn) {
        return fail(inputState, 'Nhân vật đã tấn công trong lượt này không thể đổi tư thế.');
      }
      if (card.hasChangedPositionThisTurn) {
        return fail(inputState, 'Mỗi nhân vật chỉ được đổi tư thế 1 lần mỗi lượt.');
      }
      if (computeEffectiveStats(state, card.instanceId).cannotChangePosition) {
        return fail(inputState, 'Nhân vật đang bị khóa đổi tư thế.');
      }

      const newPos = card.position === 'FACE_UP_ATK' ? 'FACE_UP_DEF' : 'FACE_UP_ATK';
      card.position = newPos;
      card.hasChangedPositionThisTurn = true;
      card.attacksRemaining = newPos === 'FACE_UP_ATK' ? 1 : 0;
      events.push({ type: 'CARD_POSITION_CHANGED', instanceId: card.instanceId, newPosition: newPos });
      return { nextState: state, events };
    }

    case 'SPECIAL_SUMMON': {
      if (state.activePlayerId !== action.playerId || !isMainPhase) {
        return fail(inputState, 'Chỉ được Triệu hồi Đặc biệt trong Main Phase.');
      }
      const card = state.cards[action.instanceId];
      if (!card || card.zone !== 'HAND' || card.controllerId !== action.playerId) {
        return fail(inputState, 'Lá bài không hợp lệ.');
      }
      const handler = getCardEffect(card.cardId);
      if (!handler?.canSpecialSummonFromHand?.(state, card)) {
        return fail(inputState, 'Lá bài này không đủ điều kiện Triệu hồi Đặc biệt từ tay.');
      }

      // Some special summons require a tribute (e.g. Thánh Gióng tributing Ngựa Sắt)
      const tributes = action.tributeInstanceIds ?? [];
      for (const tid of tributes) {
        const tc = state.cards[tid];
        if (!tc || tc.zone !== 'MONSTER_ZONE' || tc.controllerId !== action.playerId) {
          return fail(inputState, 'Vật hiến tế không hợp lệ.');
        }
        sendToGraveyard(ctx, tid);
      }

      const slot = getEmptyMonsterSlot(state, action.playerId, action.slotIndex);
      if (slot === null) {
        return fail(inputState, 'Không còn ô Nhân vật trống.');
      }

      const pos = action.position ?? 'FACE_UP_ATK';
      detachCardFromZone(state, card);
      card.zone = 'MONSTER_ZONE';
      card.slotIndex = slot;
      card.controllerId = action.playerId;
      card.position = pos;
      card.turnPlacedOnField = state.turnNumber;
      card.attacksRemaining = pos === 'FACE_UP_ATK' ? 1 : 0;
      state.players[action.playerId]!.monsterZones[slot] = card.instanceId;

      events.push({
        type: 'CARD_SUMMONED',
        playerId: action.playerId,
        instanceId: card.instanceId,
        cardId: card.cardId,
        slotIndex: slot,
        position: pos,
        summonKind: 'SPECIAL',
      });
      if (!card.isNegated) handler.onSummon?.(ctx, card);
      notifyOpponentSummonAuras(ctx, action.playerId, card);
      state.lastActionWindow = {
        kind: 'SPECIAL_SUMMON',
        triggerPlayerId: action.playerId,
        relatedInstanceIds: [card.instanceId],
      };
      openResponseWindow(ctx, getOpponentId(state, action.playerId));
      checkWinCondition(state, ctx);
      return { nextState: state, events };
    }

    case 'SET_SPELL_TRAP': {
      if (state.activePlayerId !== action.playerId || !isMainPhase) {
        return fail(inputState, 'Chỉ được đặt úp Phép/Bẫy trong Main Phase.');
      }
      const card = state.cards[action.instanceId];
      const def = card ? getCardDef(card.cardId) : undefined;
      if (!card || !def || card.zone !== 'HAND' || card.controllerId !== action.playerId) {
        return fail(inputState, 'Lá bài không nằm trên tay bạn.');
      }
      if (def.category !== 'SPELL' && def.category !== 'TRAP') {
        return fail(inputState, 'Chỉ Phép/Bẫy mới được đặt vào ô Phép/Bẫy.');
      }

      const player = state.players[action.playerId];
      if (!player) return fail(inputState, 'Người chơi không tồn tại.');

      if (def.category === 'SPELL' && def.subType === 'FIELD') {
        if (player.fieldZone) {
          sendToGraveyard(ctx, player.fieldZone);
        }
        detachCardFromZone(state, card);
        card.zone = 'FIELD_ZONE';
        card.position = 'FACE_DOWN';
        card.turnPlacedOnField = state.turnNumber;
        player.fieldZone = card.instanceId;
        appendLog(state, `${player.displayName} đặt úp 1 lá Trận Đồ.`, action.playerId);
        return { nextState: state, events };
      }

      const slot = getEmptySpellTrapSlot(state, action.playerId, action.slotIndex);
      if (slot === null) return fail(inputState, 'Hàng Phép/Bẫy đã đầy.');

      detachCardFromZone(state, card);
      card.zone = 'SPELL_TRAP_ZONE';
      card.slotIndex = slot;
      card.position = 'FACE_DOWN';
      card.turnPlacedOnField = state.turnNumber;
      player.spellTrapZones[slot] = card.instanceId;

      events.push({
        type: 'CARD_SET',
        playerId: action.playerId,
        instanceId: card.instanceId,
        zone: 'SPELL_TRAP_ZONE',
        slotIndex: slot,
      });
      appendLog(state, `${player.displayName} đặt úp 1 lá Phép/Bẫy.`, action.playerId);
      return { nextState: state, events };
    }

    case 'ACTIVATE_SPELL': {
      const card = state.cards[action.instanceId];
      const def = card ? getCardDef(card.cardId) : undefined;
      if (!card || !def || card.controllerId !== action.playerId || def.category !== 'SPELL') {
        return fail(inputState, 'Lá Phép không hợp lệ.');
      }

      const isChainWindow = state.pendingPrompt?.type === 'CHAIN_RESPONSE';
      if (isChainWindow) {
        if (!canActivateInResponse(state, card, action.playerId)) {
          return fail(inputState, 'Không thể kích hoạt lá Phép này trong chuỗi hiện tại.');
        }
      } else {
        if (state.activePlayerId !== action.playerId) {
          return fail(inputState, 'Chưa tới lượt bạn.');
        }
        if (def.subType !== 'QUICK_PLAY' && !isMainPhase) {
          return fail(inputState, 'Phép Thường/Trang Bị/Trận Đồ/Vĩnh Cửu chỉ dùng trong Main Phase.');
        }
        if (card.zone === 'SPELL_TRAP_ZONE' && card.position === 'FACE_DOWN' && def.subType === 'QUICK_PLAY' && card.turnPlacedOnField >= state.turnNumber) {
          return fail(inputState, 'Phép Tức Thời vừa đặt úp chưa thể kích hoạt trong cùng lượt.');
        }
        if (card.zone !== 'HAND' && !(card.zone === 'SPELL_TRAP_ZONE' && card.position === 'FACE_DOWN')) {
          return fail(inputState, 'Lá Phép không ở vị trí có thể kích hoạt.');
        }
      }

      const handler = getCardEffect(card.cardId);
      const canErr = handler?.canActivate?.(state, {
        playerId: action.playerId,
        source: card,
        targetInstanceIds: action.targetInstanceIds,
        discardInstanceIds: action.discardInstanceIds,
        choice: action.choice,
      });
      if (canErr) return fail(inputState, canErr);

      const player = state.players[action.playerId]!;

      if (def.subType === 'FIELD') {
        if (player.fieldZone && player.fieldZone !== card.instanceId) {
          sendToGraveyard(ctx, player.fieldZone);
        }
        if (card.zone !== 'FIELD_ZONE') {
          detachCardFromZone(state, card);
          card.zone = 'FIELD_ZONE';
          player.fieldZone = card.instanceId;
        }
        card.position = 'FACE_UP';
        card.turnPlacedOnField = state.turnNumber;
      } else if (card.zone === 'HAND') {
        const slot = getEmptySpellTrapSlot(state, action.playerId, action.slotIndex);
        if (slot === null) return fail(inputState, 'Hàng Phép/Bẫy đã đầy.');
        detachCardFromZone(state, card);
        card.zone = 'SPELL_TRAP_ZONE';
        card.slotIndex = slot;
        card.position = 'FACE_UP';
        card.turnPlacedOnField = state.turnNumber;
        player.spellTrapZones[slot] = card.instanceId;
      } else {
        card.position = 'FACE_UP';
      }

      events.push({
        type: 'SPELL_ACTIVATED',
        playerId: action.playerId,
        instanceId: card.instanceId,
        cardId: card.cardId,
      });
      appendLog(state, `${player.displayName} kích hoạt Phép "${def.name}"!`, action.playerId);

      // CHAR_097 Phú Ông: mỗi khi địch kích hoạt Phép, địch mất 500 LP
      const oppId = getOpponentId(state, action.playerId);
      const opp = state.players[oppId];
      if (opp) {
        const hasPhuOngDef = opp.monsterZones.some((id) => {
          if (!id) return false;
          const m = state.cards[id];
          return m && m.cardId === 'CHAR_097' && m.position === 'FACE_UP_DEF' && !m.isNegated;
        });
        if (hasPhuOngDef) {
          inflictDamage(ctx, action.playerId, 500, 'Phú Ông thu tô');
        }
      }

      state.lastActionWindow = {
        kind: 'SPELL_TRAP',
        triggerPlayerId: action.playerId,
        relatedInstanceIds: [card.instanceId],
      };

      pushChainLink(ctx, {
        playerId: action.playerId,
        sourceInstanceId: card.instanceId,
        cardId: card.cardId,
        effectId: 'ACTIVATE',
        spellSpeed: getCardSpellSpeed(def),
        targetInstanceIds: action.targetInstanceIds ?? [],
        meta: {
          choice: action.choice,
          discardInstanceIds: action.discardInstanceIds,
        },
      });

      checkWinCondition(state, ctx);
      return { nextState: state, events };
    }

    case 'ACTIVATE_TRAP': {
      const card = state.cards[action.instanceId];
      const def = card ? getCardDef(card.cardId) : undefined;
      if (!card || !def || card.controllerId !== action.playerId || def.category !== 'TRAP') {
        return fail(inputState, 'Lá Bẫy không hợp lệ.');
      }
      if (!canActivateInResponse(state, card, action.playerId)) {
        return fail(inputState, 'Chưa đủ điều kiện kích hoạt lá Bẫy này.');
      }

      const handler = getCardEffect(card.cardId);
      const canErr = handler?.canActivate?.(state, {
        playerId: action.playerId,
        source: card,
        targetInstanceIds: action.targetInstanceIds,
        choice: action.choice,
      });
      if (canErr) return fail(inputState, canErr);

      card.position = 'FACE_UP';
      events.push({
        type: 'TRAP_ACTIVATED',
        playerId: action.playerId,
        instanceId: card.instanceId,
        cardId: card.cardId,
      });
      appendLog(state, `${state.players[action.playerId]?.displayName ?? action.playerId} kích hoạt Bẫy "${def.name}"!`, action.playerId);

      state.lastActionWindow = {
        kind: 'SPELL_TRAP',
        triggerPlayerId: action.playerId,
        relatedInstanceIds: [card.instanceId],
      };

      pushChainLink(ctx, {
        playerId: action.playerId,
        sourceInstanceId: card.instanceId,
        cardId: card.cardId,
        effectId: 'ACTIVATE',
        spellSpeed: getCardSpellSpeed(def),
        targetInstanceIds: action.targetInstanceIds ?? [],
        meta: { choice: action.choice },
      });

      checkWinCondition(state, ctx);
      return { nextState: state, events };
    }

    case 'ACTIVATE_EFFECT': {
      const card = state.cards[action.instanceId];
      const def = card ? getCardDef(card.cardId) : undefined;
      if (!card || !def || card.controllerId !== action.playerId) {
        return fail(inputState, 'Lá bài không hợp lệ.');
      }
      if (card.isNegated) {
        return fail(inputState, 'Hiệu ứng lá bài này đang bị vô hiệu hóa.');
      }

      const handler = getCardEffect(card.cardId);
      if (!handler?.onActivate) {
        return fail(inputState, 'Lá bài này không có hiệu ứng kích hoạt.');
      }

      const isChainWindow = state.pendingPrompt?.type === 'CHAIN_RESPONSE';
      const isQuickOrHandTrap =
        (handler.canUseTrapOrQuick?.(state, card, action.playerId) ?? false) ||
        (card.zone === 'HAND' && def.tags.includes('HAND_TRAP'));

      if (isChainWindow) {
        if (!canActivateInResponse(state, card, action.playerId)) {
          return fail(inputState, 'Không thể nối chuỗi với hiệu ứng này.');
        }
      } else if (!isQuickOrHandTrap) {
        if (state.activePlayerId !== action.playerId || !isMainPhase) {
          return fail(inputState, 'Hiệu ứng này chỉ kích hoạt trong Main Phase của lượt mình.');
        }
        if (
          (card.zone === 'MONSTER_ZONE' || card.zone === 'SPELL_TRAP_ZONE' || card.zone === 'FIELD_ZONE') &&
          !isCardFaceUp(card)
        ) {
          return fail(inputState, 'Bài phải đang ngửa trên sân.');
        }
      }

      const canErr = handler.canActivate?.(state, {
        playerId: action.playerId,
        source: card,
        targetInstanceIds: action.targetInstanceIds,
        tributeInstanceIds: action.tributeInstanceIds,
        discardInstanceIds: action.discardInstanceIds,
        choice: action.choice,
      });
      if (canErr) return fail(inputState, canErr);

      events.push({
        type: 'EFFECT_ACTIVATED',
        playerId: action.playerId,
        instanceId: card.instanceId,
        cardId: card.cardId,
        label: def.name,
      });
      appendLog(state, `${state.players[action.playerId]?.displayName ?? action.playerId} kích hoạt hiệu ứng của "${def.name}"!`, action.playerId);

      pushChainLink(ctx, {
        playerId: action.playerId,
        sourceInstanceId: card.instanceId,
        cardId: card.cardId,
        effectId: action.effectId ?? 'EFFECT',
        spellSpeed: getCardSpellSpeed(def, isQuickOrHandTrap),
        targetInstanceIds: action.targetInstanceIds ?? [],
        meta: {
          choice: action.choice,
          tributeInstanceIds: action.tributeInstanceIds,
          discardInstanceIds: action.discardInstanceIds,
        },
      });

      checkWinCondition(state, ctx);
      return { nextState: state, events };
    }

    case 'FUSION_SUMMON': {
      // Handled via SPELL_002 Hợp Bích Huyền Tích (delegate to ACTIVATE_SPELL-like fusion flow)
      const spell = state.cards[action.spellInstanceId];
      if (!spell || spell.cardId !== 'SPELL_002' || spell.controllerId !== action.playerId) {
        return fail(inputState, 'Cần lá Hợp Bích Huyền Tích để Triệu hồi Hợp Bích.');
      }
      if (state.activePlayerId !== action.playerId || !isMainPhase) {
        return fail(inputState, 'Chỉ được Hợp Bích trong Main Phase.');
      }

      const extraCard = state.cards[action.extraCardInstanceId];
      if (!extraCard || extraCard.zone !== 'EXTRA_DECK' || extraCard.ownerId !== action.playerId) {
        return fail(inputState, 'Lá Huyền Giới không hợp lệ.');
      }

      const handler = getCardEffect('SPELL_002');
      const err = handler?.canActivate?.(state, {
        playerId: action.playerId,
        source: spell,
        targetInstanceIds: [action.extraCardInstanceId, ...action.materialInstanceIds],
      });
      if (err) return fail(inputState, err);

      const player = state.players[action.playerId]!;
      if (spell.zone === 'HAND') {
        const stSlot = getEmptySpellTrapSlot(state, action.playerId);
        if (stSlot === null) return fail(inputState, 'Hàng Phép/Bẫy đã đầy.');
        detachCardFromZone(state, spell);
        spell.zone = 'SPELL_TRAP_ZONE';
        spell.slotIndex = stSlot;
        spell.position = 'FACE_UP';
        spell.turnPlacedOnField = state.turnNumber;
        player.spellTrapZones[stSlot] = spell.instanceId;
      } else {
        spell.position = 'FACE_UP';
      }

      events.push({
        type: 'SPELL_ACTIVATED',
        playerId: action.playerId,
        instanceId: spell.instanceId,
        cardId: spell.cardId,
      });

      pushChainLink(ctx, {
        playerId: action.playerId,
        sourceInstanceId: spell.instanceId,
        cardId: spell.cardId,
        effectId: 'FUSION',
        spellSpeed: 1,
        targetInstanceIds: [action.extraCardInstanceId, ...action.materialInstanceIds],
      });

      checkWinCondition(state, ctx);
      return { nextState: state, events };
    }

    case 'DECLARE_ATTACK': {
      const err = canDeclareAttack(state, action.playerId, action.attackerInstanceId, action.targetInstanceId);
      if (err) return fail(inputState, err);

      declareAttack(ctx, action.playerId, action.attackerInstanceId, action.targetInstanceId);
      openResponseWindow(ctx, getOpponentId(state, action.playerId));
      checkWinCondition(state, ctx);
      return { nextState: state, events };
    }

    case 'QUICK_ATTACK': {
      if (state.activePlayerId !== action.playerId) {
        return fail(inputState, 'Chưa tới lượt của bạn.');
      }
      if (state.turnNumber === 1) {
        return fail(inputState, 'Không được tấn công trong Lượt 1.');
      }
      if (state.phase !== 'MAIN_1' && state.phase !== 'BATTLE') {
        return fail(inputState, 'Chỉ có thể tấn công trong Pha Chính 1 hoặc Giao Tranh.');
      }

      let curState = state;
      const allEvents: VisualEvent[] = [];

      const runStep = (stepAction: GameAction): string | null => {
        const stepRes = dispatch(curState, stepAction);
        if (stepRes.error) return stepRes.error;
        curState = stepRes.nextState;
        allEvents.push(...stepRes.events);
        return null;
      };

      const att = curState.cards[action.attackerInstanceId];
      if (!att || att.zone !== 'MONSTER_ZONE' || att.controllerId !== action.playerId) {
        return fail(inputState, 'Nhân vật tấn công không hợp lệ.');
      }

      if (curState.phase === 'MAIN_1') {
        if (att.position === 'FACE_DOWN_DEF') {
          const err = runStep({
            type: 'FLIP_SUMMON',
            playerId: action.playerId,
            instanceId: att.instanceId,
          });
          if (err) return fail(inputState, err);
        } else if (att.position === 'FACE_UP_DEF') {
          const err = runStep({
            type: 'CHANGE_POSITION',
            playerId: action.playerId,
            instanceId: att.instanceId,
          });
          if (err) return fail(inputState, err);
        }

        // If a chain/prompt opened during Flip Summon, stop here and let the chain resolve first
        if (curState.pendingPrompt || curState.chain.length > 0 || curState.winnerId) {
          return { nextState: curState, events: allEvents };
        }

        const advErr = runStep({ type: 'ADVANCE_PHASE', playerId: action.playerId });
        if (advErr) return fail(inputState, advErr);
      }

      const atkErr = runStep({
        type: 'DECLARE_ATTACK',
        playerId: action.playerId,
        attackerInstanceId: action.attackerInstanceId,
        targetInstanceId: action.targetInstanceId,
      });
      if (atkErr) return fail(inputState, atkErr);

      return { nextState: curState, events: allEvents };
    }

    case 'CHAIN_PASS':
    case 'BATTLE_REPLAY_CHOICE':
    case 'RESPOND_PROMPT':
      return fail(inputState, 'Không có cửa sổ chờ tương ứng cho hành động này.');
  }
}

export { hasFaceUpCardId };
