import type { BattlePosition, CardInstance, StatModifier, TokenOverride, ZoneType } from '../types/card.js';
import type { DelayedEffect, GameState } from '../types/gameState.js';
import { getCardDef } from '../data/registry.js';
import { getCardEffect, type EngineContext } from './effectRegistry.js';
import { allocateId, appendLog } from './init.js';
import { randomInt, shuffleArray } from './rng.js';
import { computeEffectiveStats, hasFaceUpCardId, isCardFaceUp } from './stats.js';

export function getOpponentId(state: GameState, playerId: string): string {
  return state.playerOrder[0] === playerId ? state.playerOrder[1] : state.playerOrder[0];
}

export function getEmptyMonsterSlot(
  state: GameState,
  playerId: string,
  preferredSlot?: number,
): number | null {
  const player = state.players[playerId];
  if (!player) return null;

  const isSlotAvailable = (idx: number): boolean => {
    if (idx < 0 || idx > 4) return false;
    if (player.monsterZones[idx] !== null) return false;
    const lockedUntil = player.lockedMonsterSlots[idx];
    if (lockedUntil !== undefined && lockedUntil >= state.turnNumber) {
      return false;
    }
    return true;
  };

  if (preferredSlot !== undefined && isSlotAvailable(preferredSlot)) {
    return preferredSlot;
  }
  for (let i = 0; i < 5; i++) {
    if (isSlotAvailable(i)) return i;
  }
  return null;
}

export function getEmptySpellTrapSlot(
  state: GameState,
  playerId: string,
  preferredSlot?: number,
): number | null {
  const player = state.players[playerId];
  if (!player) return null;
  if (preferredSlot !== undefined && preferredSlot >= 0 && preferredSlot <= 4 && player.spellTrapZones[preferredSlot] === null) {
    return preferredSlot;
  }
  for (let i = 0; i < 5; i++) {
    if (player.spellTrapZones[i] === null) return i;
  }
  return null;
}

export function checkWinCondition(state: GameState, ctx?: EngineContext): void {
  if (state.winnerId) return;
  for (const pid of state.playerOrder) {
    const p = state.players[pid];
    if (p && p.lp <= 0) {
      p.lp = 0;
      const winnerId = getOpponentId(state, pid);
      state.winnerId = winnerId;
      state.winReason = 'LP_ZERO';
      if (ctx) {
        ctx.events.push({ type: 'GAME_OVER', winnerId, reason: 'LP_ZERO' });
      }
      appendLog(state, `${state.players[winnerId]?.displayName ?? winnerId} giành chiến thắng (LP đối thủ về 0)!`, winnerId);
      return;
    }
  }
}

export function detachCardFromZone(state: GameState, card: CardInstance): void {
  const controller = state.players[card.controllerId];
  const owner = state.players[card.ownerId];
  if (card.zone === 'DECK' && owner) {
    owner.deck = owner.deck.filter((id) => id !== card.instanceId);
  } else if (card.zone === 'EXTRA_DECK' && owner) {
    owner.extraDeck = owner.extraDeck.filter((id) => id !== card.instanceId);
  } else if (card.zone === 'HAND' && controller) {
    controller.hand = controller.hand.filter((id) => id !== card.instanceId);
  } else if (card.zone === 'MONSTER_ZONE' && controller && card.slotIndex !== undefined) {
    if (controller.monsterZones[card.slotIndex] === card.instanceId) {
      controller.monsterZones[card.slotIndex] = null;
    }
  } else if (card.zone === 'SPELL_TRAP_ZONE' && controller && card.slotIndex !== undefined) {
    if (controller.spellTrapZones[card.slotIndex] === card.instanceId) {
      controller.spellTrapZones[card.slotIndex] = null;
    }
  } else if (card.zone === 'FIELD_ZONE' && controller) {
    if (controller.fieldZone === card.instanceId) {
      controller.fieldZone = null;
    }
  } else if (card.zone === 'GRAVEYARD' && owner) {
    owner.graveyard = owner.graveyard.filter((id) => id !== card.instanceId);
  } else if (card.zone === 'BANISHED' && owner) {
    owner.banished = owner.banished.filter((id) => id !== card.instanceId);
  }

  // If this card was equipped to another card, unlink it
  if (card.equippedToInstanceId) {
    const equippedHost = state.cards[card.equippedToInstanceId];
    if (equippedHost) {
      equippedHost.attachedInstanceIds = equippedHost.attachedInstanceIds.filter((id) => id !== card.instanceId);
    }
    card.equippedToInstanceId = undefined;
  }
}

export function drawCards(ctx: EngineContext, playerId: string, count: number, outsideDrawPhase = true): string[] {
  const { state, events } = ctx;
  const player = state.players[playerId];
  if (!player || state.winnerId) return [];

  const drawnIds: string[] = [];
  for (let i = 0; i < count; i++) {
    const topId = player.deck.shift();
    if (!topId) {
      const winnerId = getOpponentId(state, playerId);
      state.winnerId = winnerId;
      state.winReason = 'DECK_OUT';
      events.push({ type: 'GAME_OVER', winnerId, reason: 'DECK_OUT' });
      appendLog(state, `${player.displayName} hết bài rút và thua cuộc!`, playerId);
      return drawnIds;
    }
    const card = state.cards[topId];
    if (card) {
      card.zone = 'HAND';
      card.position = 'FACE_UP';
      card.controllerId = playerId;
      card.slotIndex = undefined;
    }
    player.hand.push(topId);
    drawnIds.push(topId);
  }

  if (drawnIds.length > 0) {
    events.push({ type: 'CARD_DRAWN', playerId, count: drawnIds.length, instanceIds: drawnIds });
    appendLog(state, `${player.displayName} rút ${drawnIds.length} lá bài.`, playerId);

    // CHAR_053 Người Em (Cây Khế): Mỗi lần bạn rút bài ngoài Draw Phase, hồi 400 LP
    if (outsideDrawPhase && state.phase !== 'DRAW') {
      const hasNguoiEm = player.monsterZones.some((id) => {
        if (!id) return false;
        const c = state.cards[id];
        return c && c.cardId === 'CHAR_053' && isCardFaceUp(c) && !c.isNegated;
      });
      if (hasNguoiEm) {
        healLP(ctx, playerId, 400, 'Người Em (Cây Khế)');
      }
    }
  }
  return drawnIds;
}

export function discardCards(ctx: EngineContext, playerId: string, instanceIds: string[]): void {
  const { state, events } = ctx;
  const player = state.players[playerId];
  if (!player) return;
  for (const id of instanceIds) {
    const card = state.cards[id];
    if (!card || card.zone !== 'HAND' || card.controllerId !== playerId) continue;
    sendToGraveyard(ctx, id);
  }
  if (instanceIds.length > 0) {
    appendLog(state, `${player.displayName} bỏ ${instanceIds.length} lá bài xuống Âm Phủ.`, playerId);
    void events;
  }
}

export function discardRandomCards(ctx: EngineContext, playerId: string, count: number): string[] {
  const { state } = ctx;
  const player = state.players[playerId];
  if (!player || player.hand.length === 0) return [];
  const discarded: string[] = [];
  for (let i = 0; i < count && player.hand.length > 0; i++) {
    const { value: idx, nextSeed } = randomInt(state.rngSeed, player.hand.length);
    state.rngSeed = nextSeed;
    const id = player.hand[idx];
    if (id) {
      sendToGraveyard(ctx, id);
      discarded.push(id);
    }
  }
  return discarded;
}

export function sendToGraveyard(ctx: EngineContext, instanceId: string): void {
  const { state, events } = ctx;
  const card = state.cards[instanceId];
  if (!card) return;
  const prevZone: ZoneType = card.zone;
  const wasOnField = prevZone === 'MONSTER_ZONE' || prevZone === 'SPELL_TRAP_ZONE' || prevZone === 'FIELD_ZONE';
  const prevControllerId = card.controllerId;

  // Destroy/send any attached equips to GY first
  const attachedCopy = [...card.attachedInstanceIds];
  for (const eqId of attachedCopy) {
    const eq = state.cards[eqId];
    if (eq && eq.zone === 'SPELL_TRAP_ZONE') {
      sendToGraveyard(ctx, eqId);
    }
  }
  card.attachedInstanceIds = [];

  detachCardFromZone(state, card);

  if (card.isToken) {
    delete state.cards[instanceId];
    return;
  }

  const owner = state.players[card.ownerId];
  if (!owner) return;

  card.zone = 'GRAVEYARD';
  card.controllerId = card.ownerId;
  card.slotIndex = undefined;
  card.position = 'FACE_UP';
  card.isNegated = false;
  card.negatedUntilTurn = undefined;
  card.cannotAttackTurns = 0;
  card.cannotChangePosition = false;
  card.cannotChangePositionTurns = undefined;
  card.cannotDirectAttack = false;
  card.alignmentOverride = undefined;
  card.modifiers = [];
  card.counters = {};

  owner.graveyard.push(instanceId);
  events.push({ type: 'CARD_SENT_TO_GY', instanceId, cardId: card.cardId, fromZone: prevZone });

  // Return linked banished cards (CHAR_080 Đại Bàng Tinh) or release locks (CHAR_088 Ma Bóng Đè)
  if (wasOnField) {
    const handler = getCardEffect(card.cardId);
    if (handler?.onLeaveField) {
      handler.onLeaveField(ctx, card);
    }
  }

  const handler = getCardEffect(card.cardId);
  if (handler?.onSendToGY) {
    handler.onSendToGY(ctx, card);
  }

  // FIELD_006 Âm Tào Địa Phủ: Mỗi khi có bài xuống Âm Phủ, chủ lá bài mất 200 LP
  const anyField006 = state.playerOrder.some((pid) => {
    const fId = state.players[pid]?.fieldZone;
    if (!fId) return false;
    const fc = state.cards[fId];
    return fc && fc.cardId === 'FIELD_006' && isCardFaceUp(fc) && !fc.isNegated;
  });
  if (anyField006) {
    inflictDamage(ctx, card.ownerId, 200, 'Âm Tào Địa Phủ');
  }

  // CHAR_087 Thần Trùng: mỗi khi Nhân vật địch xuống Âm Phủ, địch gửi thêm 1 lá trên cùng Deck xuống Âm Phủ và mất 500 LP
  const def = getCardDef(card.cardId);
  if (def && (def.category === 'CHARACTER' || def.category === 'EXTRA_CHARACTER')) {
    const oppId = getOpponentId(state, prevControllerId);
    const opp = state.players[oppId];
    if (opp && hasFaceUpCardId(state, oppId, 'CHAR_087')) {
      const targetPlayer = state.players[card.ownerId];
      if (targetPlayer && targetPlayer.deck.length > 0 && card.ownerId !== oppId) {
        const millId = targetPlayer.deck[0];
        if (millId) {
          // Avoid infinite recursion for CHAR_087 mill by temporarily flagging or only triggering from non-mill
          const millCard = state.cards[millId];
          if (millCard) {
            targetPlayer.deck.shift();
            millCard.zone = 'GRAVEYARD';
            millCard.position = 'FACE_UP';
            targetPlayer.graveyard.push(millId);
            events.push({ type: 'CARD_SENT_TO_GY', instanceId: millId, cardId: millCard.cardId, fromZone: 'DECK' });
          }
        }
        inflictDamage(ctx, card.ownerId, 500, 'Thần Trùng');
      }
    }
  }

  // Record last action window for traps like TRAP_011 (Cầu Nại Hà)
  if (wasOnField) {
    state.lastActionWindow = {
      kind: 'SEND_TO_GY',
      triggerPlayerId: prevControllerId,
      relatedInstanceIds: [instanceId],
    };
  }
}

export function destroyCard(
  ctx: EngineContext,
  instanceId: string,
  reason: 'BATTLE' | 'EFFECT',
  destroyerPlayerId?: string,
): boolean {
  const { state, events } = ctx;
  const card = state.cards[instanceId];
  if (!card) return false;
  if (card.zone !== 'MONSTER_ZONE' && card.zone !== 'SPELL_TRAP_ZONE' && card.zone !== 'FIELD_ZONE') {
    return false;
  }

  const stats = computeEffectiveStats(state, instanceId);

  if (reason === 'EFFECT') {
    if (stats.cannotBeDestroyedByEffect) {
      appendLog(state, `${getCardDef(card.cardId)?.name ?? card.cardId} miễn nhiễm phá hủy bởi hiệu ứng!`);
      return false;
    }
    // EQUIP_002 Gươm Thuận Thiên: bảo vệ bài mang gươm khỏi phá hủy bằng hiệu ứng 1 lần/lượt
    if (!card.protectionUsedThisTurn) {
      const hasGuom = card.attachedInstanceIds.some((id) => {
        const eq = state.cards[id];
        return eq && eq.cardId === 'EQUIP_002' && isCardFaceUp(eq) && !eq.isNegated;
      });
      if (hasGuom) {
        card.protectionUsedThisTurn = true;
        appendLog(state, `Gươm Thuận Thiên bảo vệ ${getCardDef(card.cardId)?.name ?? card.cardId} khỏi bị phá hủy!`);
        return false;
      }
    }
  }

  // Check if EQUIP_003 (Roi Sắt Phù Đổng) is being destroyed while attached
  if (card.cardId === 'EQUIP_003' && card.equippedToInstanceId) {
    const host = state.cards[card.equippedToInstanceId];
    if (host && host.zone === 'MONSTER_ZONE') {
      addModifier(ctx, host.instanceId, {
        sourceInstanceId: card.instanceId,
        atkDelta: 400,
        defDelta: 0,
        expiresAt: 'PERMANENT',
      });
    }
  }

  card.destroyedByEffectThisTurn = reason === 'EFFECT';

  events.push({ type: 'CARD_DESTROYED', instanceId, cardId: card.cardId, reason });
  appendLog(
    state,
    `${getCardDef(card.cardId)?.name ?? card.cardId} bị phá hủy (${reason === 'BATTLE' ? 'Giao tranh' : 'Hiệu ứng'}).`,
  );

  // Move to GY (or banish if destroyed by Lê Lợi + Gươm Thuận Thiên)
  const leLoiBanish =
    reason === 'BATTLE' &&
    destroyerPlayerId &&
    hasFaceUpCardId(state, destroyerPlayerId, 'CHAR_029') &&
    Object.values(state.cards).some(
      (c) =>
        c.zone === 'MONSTER_ZONE' &&
        c.controllerId === destroyerPlayerId &&
        c.cardId === 'CHAR_029' &&
        !c.isNegated &&
        c.attachedInstanceIds.some((eqId) => state.cards[eqId]?.cardId === 'EQUIP_002'),
    );

  if (leLoiBanish) {
    banishCard(ctx, instanceId);
  } else {
    sendToGraveyard(ctx, instanceId);
  }

  const handler = getCardEffect(card.cardId);
  if (handler?.onDestroyed) {
    handler.onDestroyed(ctx, card, reason, destroyerPlayerId);
  }

  return true;
}

export function banishCard(ctx: EngineContext, instanceId: string): void {
  const { state, events } = ctx;
  const card = state.cards[instanceId];
  if (!card) return;
  const wasOnField = card.zone === 'MONSTER_ZONE' || card.zone === 'SPELL_TRAP_ZONE' || card.zone === 'FIELD_ZONE';

  const attachedCopy = [...card.attachedInstanceIds];
  for (const eqId of attachedCopy) {
    const eq = state.cards[eqId];
    if (eq && eq.zone === 'SPELL_TRAP_ZONE') {
      sendToGraveyard(ctx, eqId);
    }
  }
  card.attachedInstanceIds = [];

  detachCardFromZone(state, card);

  if (card.isToken) {
    delete state.cards[instanceId];
    return;
  }

  const owner = state.players[card.ownerId];
  if (!owner) return;

  card.zone = 'BANISHED';
  card.controllerId = card.ownerId;
  card.slotIndex = undefined;
  card.position = 'FACE_UP';
  card.modifiers = [];
  owner.banished.push(instanceId);
  events.push({ type: 'CARD_BANISHED', instanceId, cardId: card.cardId });
  appendLog(state, `${getCardDef(card.cardId)?.name ?? card.cardId} bị Phong Ấn!`);

  if (wasOnField) {
    const handler = getCardEffect(card.cardId);
    if (handler?.onLeaveField) handler.onLeaveField(ctx, card);
  }
}

export function bounceToHand(ctx: EngineContext, instanceId: string): void {
  const { state, events } = ctx;
  const card = state.cards[instanceId];
  if (!card) return;
  const wasOnField = card.zone === 'MONSTER_ZONE' || card.zone === 'SPELL_TRAP_ZONE' || card.zone === 'FIELD_ZONE';

  const attachedCopy = [...card.attachedInstanceIds];
  for (const eqId of attachedCopy) {
    const eq = state.cards[eqId];
    if (eq && eq.zone === 'SPELL_TRAP_ZONE') {
      sendToGraveyard(ctx, eqId);
    }
  }
  card.attachedInstanceIds = [];

  detachCardFromZone(state, card);

  if (card.isToken) {
    delete state.cards[instanceId];
    return;
  }

  const owner = state.players[card.ownerId];
  if (!owner) return;

  card.zone = 'HAND';
  card.controllerId = card.ownerId;
  card.slotIndex = undefined;
  card.position = 'FACE_UP';
  card.isNegated = false;
  card.modifiers = [];
  card.counters = {};
  owner.hand.push(instanceId);

  events.push({ type: 'CARD_RETURNED_TO_HAND', instanceId, playerId: card.ownerId });
  appendLog(state, `${getCardDef(card.cardId)?.name ?? card.cardId} được trả về tay ${owner.displayName}.`);

  if (wasOnField) {
    const handler = getCardEffect(card.cardId);
    if (handler?.onLeaveField) handler.onLeaveField(ctx, card);
  }
}

export function shuffleIntoDeck(ctx: EngineContext, instanceId: string, toBottom = false): void {
  const { state } = ctx;
  const card = state.cards[instanceId];
  if (!card) return;
  const wasOnField = card.zone === 'MONSTER_ZONE' || card.zone === 'SPELL_TRAP_ZONE' || card.zone === 'FIELD_ZONE';

  detachCardFromZone(state, card);
  if (card.isToken) {
    delete state.cards[instanceId];
    return;
  }

  const owner = state.players[card.ownerId];
  if (!owner) return;

  card.zone = 'DECK';
  card.controllerId = card.ownerId;
  card.slotIndex = undefined;
  card.position = 'FACE_DOWN';
  card.modifiers = [];
  card.counters = {};

  if (toBottom) {
    owner.deck.push(instanceId);
  } else {
    owner.deck.push(instanceId);
    const { shuffled, nextSeed } = shuffleArray(owner.deck, state.rngSeed);
    state.rngSeed = nextSeed;
    owner.deck = shuffled;
  }

  if (wasOnField) {
    const handler = getCardEffect(card.cardId);
    if (handler?.onLeaveField) handler.onLeaveField(ctx, card);
  }
}

export function specialSummon(
  ctx: EngineContext,
  playerId: string,
  instanceId: string,
  position: 'FACE_UP_ATK' | 'FACE_UP_DEF' = 'FACE_UP_ATK',
  preferredSlot?: number,
): boolean {
  const { state, events } = ctx;
  const card = state.cards[instanceId];
  const player = state.players[playerId];
  if (!card || !player) return false;

  const slot = getEmptyMonsterSlot(state, playerId, preferredSlot);
  if (slot === null) return false;

  detachCardFromZone(state, card);
  card.controllerId = playerId;
  card.zone = 'MONSTER_ZONE';
  card.slotIndex = slot;
  card.position = position;
  card.turnPlacedOnField = state.turnNumber;
  card.hasAttackedThisTurn = false;
  card.attacksRemaining = position === 'FACE_UP_ATK' ? 1 : 0;
  card.hasChangedPositionThisTurn = false;
  player.monsterZones[slot] = instanceId;

  events.push({
    type: 'CARD_SUMMONED',
    playerId,
    instanceId,
    cardId: card.cardId,
    slotIndex: slot,
    position,
    summonKind: 'SPECIAL',
  });
  appendLog(state, `${player.displayName} Triệu hồi Đặc biệt ${getCardDef(card.cardId)?.name ?? card.cardId}!`, playerId);

  const handler = getCardEffect(card.cardId);
  if (handler?.onSummon && !card.isNegated) {
    handler.onSummon(ctx, card);
  }

  notifyOpponentSummonAuras(ctx, playerId, card);
  state.lastActionWindow = {
    kind: 'SPECIAL_SUMMON',
    triggerPlayerId: playerId,
    relatedInstanceIds: [instanceId],
  };

  return true;
}

export function notifyOpponentSummonAuras(ctx: EngineContext, summonPlayerId: string, summonedCard: CardInstance): void {
  const { state } = ctx;
  const oppId = getOpponentId(state, summonPlayerId);
  const opp = state.players[oppId];
  if (!opp) return;
  for (const mId of opp.monsterZones) {
    if (!mId) continue;
    const c = state.cards[mId];
    if (c && isCardFaceUp(c) && !c.isNegated) {
      const handler = getCardEffect(c.cardId);
      if (handler?.onOpponentSummon) {
        handler.onOpponentSummon(ctx, c, summonedCard);
      }
    }
  }
}

export function searchDeck(
  ctx: EngineContext,
  playerId: string,
  predicate: (card: CardInstance) => boolean,
  destination: 'HAND' | 'FIELD_ATK' | 'FIELD_DEF' | 'SPELL_SET' = 'HAND',
): CardInstance | null {
  const { state, events } = ctx;
  const player = state.players[playerId];
  if (!player) return null;

  const foundId = player.deck.find((id) => {
    const c = state.cards[id];
    return c ? predicate(c) : false;
  });
  if (!foundId) return null;

  const card = state.cards[foundId];
  if (!card) return null;

  if (destination === 'HAND') {
    detachCardFromZone(state, card);
    card.zone = 'HAND';
    card.position = 'FACE_UP';
    card.controllerId = playerId;
    player.hand.push(foundId);
    events.push({ type: 'CARD_DRAWN', playerId, count: 1, instanceIds: [foundId] });
    appendLog(state, `${player.displayName} tìm "${getCardDef(card.cardId)?.name ?? card.cardId}" từ Deck lên tay.`, playerId);
  } else if (destination === 'FIELD_ATK' || destination === 'FIELD_DEF') {
    specialSummon(ctx, playerId, foundId, destination === 'FIELD_ATK' ? 'FACE_UP_ATK' : 'FACE_UP_DEF');
  } else if (destination === 'SPELL_SET') {
    const slot = getEmptySpellTrapSlot(state, playerId);
    if (slot === null) return null;
    detachCardFromZone(state, card);
    card.zone = 'SPELL_TRAP_ZONE';
    card.slotIndex = slot;
    card.position = 'FACE_DOWN';
    card.controllerId = playerId;
    card.turnPlacedOnField = state.turnNumber;
    player.spellTrapZones[slot] = foundId;
    events.push({ type: 'CARD_SET', playerId, instanceId: foundId, zone: 'SPELL_TRAP_ZONE', slotIndex: slot });
  }

  // Shuffle remaining deck
  const { shuffled, nextSeed } = shuffleArray(player.deck, state.rngSeed);
  state.rngSeed = nextSeed;
  player.deck = shuffled;

  return card;
}

export function changePosition(ctx: EngineContext, instanceId: string, newPos: BattlePosition): boolean {
  const { state, events } = ctx;
  const card = state.cards[instanceId];
  if (!card || card.zone !== 'MONSTER_ZONE') return false;
  const oldPos = card.position;
  card.position = newPos;
  card.hasChangedPositionThisTurn = true;
  if (newPos === 'FACE_UP_ATK' && !card.hasAttackedThisTurn && card.cannotAttackTurns === 0) {
    card.attacksRemaining = Math.max(card.attacksRemaining, 1);
  } else if (newPos !== 'FACE_UP_ATK') {
    card.attacksRemaining = 0;
  }

  if (oldPos === 'FACE_DOWN_DEF' && (newPos === 'FACE_UP_ATK' || newPos === 'FACE_UP_DEF')) {
    events.push({ type: 'CARD_FLIPPED', instanceId, cardId: card.cardId, newPosition: newPos });
  } else {
    events.push({ type: 'CARD_POSITION_CHANGED', instanceId, newPosition: newPos });
  }
  return true;
}

export function inflictDamage(
  ctx: EngineContext,
  playerId: string,
  amount: number,
  reason: string,
  sourcePlayerId?: string,
): number {
  const { state, events } = ctx;
  if (amount <= 0 || state.winnerId) return 0;
  const player = state.players[playerId];
  if (!player) return 0;

  player.lp = Math.max(0, player.lp - amount);
  events.push({ type: 'LP_CHANGED', playerId, delta: -amount, newLp: player.lp, reason });
  appendLog(state, `${player.displayName} mất ${amount} LP (${reason}). Còn ${player.lp} LP.`, playerId);

  if (sourcePlayerId && sourcePlayerId !== playerId) {
    state.lastActionWindow = {
      kind: 'EFFECT_DAMAGE',
      triggerPlayerId: sourcePlayerId,
      relatedInstanceIds: [],
      damageAmount: amount,
    };
  }

  checkWinCondition(state, ctx);
  return amount;
}

export function healLP(ctx: EngineContext, playerId: string, amount: number, reason: string): number {
  const { state, events } = ctx;
  if (amount <= 0 || state.winnerId) return 0;
  const player = state.players[playerId];
  if (!player) return 0;

  player.lp += amount;
  events.push({ type: 'LP_CHANGED', playerId, delta: amount, newLp: player.lp, reason });
  appendLog(state, `${player.displayName} hồi ${amount} LP (${reason}). Hiện tại ${player.lp} LP.`, playerId);
  return amount;
}

export function addModifier(
  ctx: EngineContext,
  targetInstanceId: string,
  input: Omit<StatModifier, 'id'>,
): void {
  const { state } = ctx;
  const card = state.cards[targetInstanceId];
  if (!card) return;
  const mod: StatModifier = {
    id: allocateId(state, 'mod'),
    ...input,
  };
  card.modifiers.push(mod);
}

export function removeNegativeModifiers(ctx: EngineContext, targetInstanceId: string): void {
  const card = ctx.state.cards[targetInstanceId];
  if (!card) return;
  card.modifiers = card.modifiers.filter((m) => m.atkDelta >= 0 && m.defDelta >= 0);
  card.cannotAttackTurns = 0;
  card.cannotChangePosition = false;
  card.cannotChangePositionTurns = 0;
}

export function stealControl(
  ctx: EngineContext,
  instanceId: string,
  newControllerId: string,
  returnAtEndOfTurn = true,
): boolean {
  const { state, events } = ctx;
  const card = state.cards[instanceId];
  if (!card || card.zone !== 'MONSTER_ZONE') return false;
  if (card.controllerId === newControllerId) return false;

  // CHAR_024 Trần Hưng Đạo Aura: DANH_TUONG phe mình không thể bị cướp kiểm soát
  const def = getCardDef(card.cardId);
  if (def?.tags.includes('DANH_TUONG') && hasFaceUpCardId(state, card.controllerId, 'CHAR_024')) {
    appendLog(state, `${def.name} được Trần Hưng Đạo bảo hộ, không thể bị cướp quyền kiểm soát!`);
    return false;
  }

  const slot = getEmptyMonsterSlot(state, newControllerId);
  if (slot === null) return false;

  const oldControllerId = card.controllerId;
  const oldController = state.players[oldControllerId];
  const newController = state.players[newControllerId];
  if (!oldController || !newController) return false;

  if (card.slotIndex !== undefined && oldController.monsterZones[card.slotIndex] === instanceId) {
    oldController.monsterZones[card.slotIndex] = null;
  }

  card.controllerId = newControllerId;
  card.slotIndex = slot;
  newController.monsterZones[slot] = instanceId;
  if (card.position === 'FACE_UP_ATK') {
    card.attacksRemaining = Math.max(card.attacksRemaining, 1);
  }

  events.push({ type: 'CONTROL_STOLEN', instanceId, newControllerId });
  appendLog(state, `${newController.displayName} đoạt quyền kiểm soát ${def?.name ?? card.cardId}!`, newControllerId);

  if (returnAtEndOfTurn) {
    scheduleDelayedEffect(state, {
      triggerPhase: 'END',
      triggerTurn: state.turnNumber,
      ownerId: oldControllerId,
      sourceInstanceId: instanceId,
      cardId: card.cardId,
      effectKey: 'RETURN_CONTROL',
      targetInstanceId: instanceId,
      meta: { originalControllerId: oldControllerId },
    });
  }

  return true;
}

export function negateEffect(ctx: EngineContext, instanceId: string, untilTurn?: number): void {
  const card = ctx.state.cards[instanceId];
  if (!card) return;
  card.isNegated = true;
  card.negatedUntilTurn = untilTurn;
}

export function spawnToken(
  ctx: EngineContext,
  playerId: string,
  tokenOverride: TokenOverride,
  position: 'FACE_UP_ATK' | 'FACE_UP_DEF' = 'FACE_UP_ATK',
  preferredSlot?: number,
): CardInstance | null {
  const { state, events } = ctx;
  const player = state.players[playerId];
  if (!player) return null;

  const slot = getEmptyMonsterSlot(state, playerId, preferredSlot);
  if (slot === null) return null;

  const instanceId = allocateId(state, 'tok');
  const token: CardInstance = {
    instanceId,
    cardId: 'TOKEN',
    ownerId: playerId,
    controllerId: playerId,
    zone: 'MONSTER_ZONE',
    slotIndex: slot,
    position,
    turnPlacedOnField: state.turnNumber,
    hasAttackedThisTurn: false,
    attacksRemaining: position === 'FACE_UP_ATK' ? 1 : 0,
    hasChangedPositionThisTurn: false,
    isNegated: false,
    cannotAttackTurns: 0,
    cannotChangePosition: false,
    cannotBeTributed: false,
    counters: {},
    attachedInstanceIds: [],
    modifiers: [],
    isToken: true,
    tokenOverride,
  };

  state.cards[instanceId] = token;
  player.monsterZones[slot] = instanceId;
  events.push({ type: 'TOKEN_SPAWNED', playerId, instanceId, name: tokenOverride.name, slotIndex: slot });
  appendLog(state, `${player.displayName} triệu hồi Token "${tokenOverride.name}" (${tokenOverride.atk}/${tokenOverride.def}).`, playerId);
  return token;
}

export function addCounter(
  ctx: EngineContext,
  instanceId: string,
  counterName: string,
  delta: number,
): number {
  const { state, events } = ctx;
  const card = state.cards[instanceId];
  if (!card) return 0;
  const prev = card.counters[counterName] ?? 0;
  const next = Math.max(0, prev + delta);
  card.counters[counterName] = next;
  events.push({ type: 'COUNTER_CHANGED', instanceId, counterName, delta, newValue: next });
  return next;
}

export function lockMonsterSlot(
  ctx: EngineContext,
  targetPlayerId: string,
  slotIndex: number,
  durationTurns: number,
): boolean {
  const { state, events } = ctx;
  const target = state.players[targetPlayerId];
  if (!target || slotIndex < 0 || slotIndex > 4) return false;
  if (target.monsterZones[slotIndex] !== null) return false;
  const untilTurn = state.turnNumber + durationTurns;
  target.lockedMonsterSlots[slotIndex] = untilTurn;
  events.push({ type: 'SLOT_LOCKED', playerId: targetPlayerId, slotIndex, untilTurn });
  appendLog(state, `Ô Nhân vật #${slotIndex + 1} của ${target.displayName} bị khóa đến hết lượt ${untilTurn}!`);
  return true;
}

export function scheduleDelayedEffect(
  state: GameState,
  input: Omit<DelayedEffect, 'id'>,
): void {
  state.delayedEffects.push({
    id: allocateId(state, 'delay'),
    ...input,
  });
}

export function countPlayerMonsters(state: GameState, playerId: string): number {
  const p = state.players[playerId];
  if (!p) return 0;
  return p.monsterZones.filter((id) => id !== null).length;
}
