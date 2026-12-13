import type { CardDefinition, CardInstance } from '../types/card.js';
import type { ChainLink, GameState } from '../types/gameState.js';
import { getCardDef } from '../data/registry.js';
import { checkBattleReplay, resolveDamageStep } from './combat.js';
import { getCardEffect, type EngineContext } from './effectRegistry.js';
import { appendLog } from './init.js';
import { getOpponentId } from './primitives.js';
import { isCardFaceUp } from './stats.js';

export function getCardSpellSpeed(def: CardDefinition | undefined, isQuickEffect = false): 1 | 2 | 3 {
  if (!def) return 1;
  if (def.category === 'TRAP') {
    return def.subType === 'COUNTER' ? 3 : 2;
  }
  if (def.category === 'SPELL') {
    return def.subType === 'QUICK_PLAY' ? 2 : 1;
  }
  if (isQuickEffect || def.tags.includes('HAND_TRAP')) {
    return 2;
  }
  return 1;
}

export function getMinimumRequiredSpellSpeed(state: GameState): 1 | 2 | 3 {
  if (state.chain.length === 0) return 1;
  const topLink = state.chain[state.chain.length - 1];
  if (topLink && topLink.spellSpeed === 3) return 3;
  return 2;
}

export function canActivateInResponse(state: GameState, card: CardInstance, playerId: string): boolean {
  if (card.controllerId !== playerId) return false;
  if (state.chain.length >= 16) return false;
  // Never allow the same card instance to chain onto itself in the same Chain
  if (state.chain.some((l) => l.sourceInstanceId === card.instanceId)) return false;

  const def = getCardDef(card.cardId);
  if (!def) return false;

  const minSpeed = getMinimumRequiredSpellSpeed(state);

  // Traps disabled during Quang Trung's Battle Phase
  if (def.category === 'TRAP' && state.trapsDisabledThisBattlePhase && playerId !== state.activePlayerId) {
    return false;
  }

  // Ngọc Hoàng (CHAR_009) prevents opponent from chaining on its summon
  if (
    state.lastActionWindow?.kind === 'SUMMON' &&
    state.lastActionWindow.relatedInstanceIds.some((id) => state.cards[id]?.cardId === 'CHAR_009') &&
    playerId !== state.lastActionWindow.triggerPlayerId
  ) {
    return false;
  }

  if (card.zone === 'HAND') {
    // HAND_TRAP monsters
    if (def.category === 'CHARACTER' && def.tags.includes('HAND_TRAP')) {
      if (minSpeed > 2) return false;
      const handler = getCardEffect(card.cardId);
      if (handler?.canActivate) {
        return handler.canActivate(state, { playerId, source: card }) === null;
      }
      return false;
    }
    // QUICK_PLAY Spell from hand during active player's turn
    if (def.category === 'SPELL' && def.subType === 'QUICK_PLAY' && state.activePlayerId === playerId) {
      if (minSpeed > 2) return false;
      const handler = getCardEffect(card.cardId);
      if (handler?.canActivate) {
        return handler.canActivate(state, { playerId, source: card }) === null;
      }
      return true;
    }
    return false;
  }

  if (card.zone === 'SPELL_TRAP_ZONE') {
    if (def.category === 'TRAP') {
      const speed = def.subType === 'COUNTER' ? 3 : 2;
      if (speed < minSpeed) return false;
      // Cannot activate a trap on the turn it was set
      if (card.position === 'FACE_DOWN' && card.turnPlacedOnField >= state.turnNumber) {
        return false;
      }
      if (card.position === 'FACE_UP' && card.cardId !== 'TRAP_010') {
        return false;
      }
      const handler = getCardEffect(card.cardId);
      if (handler?.canActivate) {
        return handler.canActivate(state, { playerId, source: card }) === null;
      }
      return true;
    }
    if (def.category === 'SPELL' && def.subType === 'QUICK_PLAY') {
      if (minSpeed > 2) return false;
      if (card.position === 'FACE_DOWN' && card.turnPlacedOnField >= state.turnNumber) {
        return false;
      }
      const handler = getCardEffect(card.cardId);
      if (handler?.canActivate) {
        return handler.canActivate(state, { playerId, source: card }) === null;
      }
      return true;
    }
    return false;
  }

  if (card.zone === 'MONSTER_ZONE' && isCardFaceUp(card) && !card.isNegated) {
    if (minSpeed > 2) return false;
    const handler = getCardEffect(card.cardId);
    if (handler?.canUseTrapOrQuick?.(state, card, playerId)) {
      if (handler.canActivate) {
        return handler.canActivate(state, { playerId, source: card }) === null;
      }
      return true;
    }
  }

  return false;
}

export function playerHasAnyResponse(state: GameState, playerId: string): boolean {
  const player = state.players[playerId];
  if (!player || state.winnerId) return false;

  for (const id of player.hand) {
    const c = state.cards[id];
    if (c && canActivateInResponse(state, c, playerId)) return true;
  }
  for (const id of player.spellTrapZones) {
    if (!id) continue;
    const c = state.cards[id];
    if (c && canActivateInResponse(state, c, playerId)) return true;
  }
  for (const id of player.monsterZones) {
    if (!id) continue;
    const c = state.cards[id];
    if (c && canActivateInResponse(state, c, playerId)) return true;
  }
  return false;
}

export function openResponseWindow(ctx: EngineContext, responderPlayerId: string): boolean {
  const { state } = ctx;
  if (state.winnerId) return false;

  if (playerHasAnyResponse(state, responderPlayerId)) {
    state.chainPriorityPlayerId = responderPlayerId;
    state.pendingPrompt = {
      type: 'CHAIN_RESPONSE',
      waitingPlayerId: responderPlayerId,
      timeoutAt: 0,
      options: {
        chainLength: state.chain.length,
        minSpellSpeed: getMinimumRequiredSpellSpeed(state),
      },
    };
    return true;
  }

  // If responder has nothing and there is an active chain, check if the other player wants to respond or resolve
  if (state.chain.length > 0) {
    const otherId = getOpponentId(state, responderPlayerId);
    if (state.chainPassCount === 0 && playerHasAnyResponse(state, otherId)) {
      state.chainPassCount = 1;
      state.chainPriorityPlayerId = otherId;
      state.pendingPrompt = {
        type: 'CHAIN_RESPONSE',
        waitingPlayerId: otherId,
        timeoutAt: 0,
        options: {
          chainLength: state.chain.length,
          minSpellSpeed: getMinimumRequiredSpellSpeed(state),
        },
      };
      return true;
    }
    resolveChain(ctx);
    return false;
  }

  // No chain and no response -> if battleContext pending, resolve damage step!
  if (state.battleContext && !state.battleContext.replayPending) {
    resolveDamageStep(ctx);
  }
  return false;
}

export function pushChainLink(
  ctx: EngineContext,
  params: {
    playerId: string;
    sourceInstanceId: string;
    cardId: string;
    effectId: string;
    spellSpeed: 1 | 2 | 3;
    targetInstanceIds?: string[];
    meta?: Record<string, unknown>;
  },
): ChainLink {
  const { state, events } = ctx;
  const link: ChainLink = {
    linkNumber: state.chain.length + 1,
    playerId: params.playerId,
    sourceInstanceId: params.sourceInstanceId,
    cardId: params.cardId,
    effectId: params.effectId,
    spellSpeed: params.spellSpeed,
    targetInstanceIds: params.targetInstanceIds ?? [],
    negated: false,
    meta: params.meta,
  };
  state.chain.push(link);
  state.chainPassCount = 0;

  events.push({
    type: 'CHAIN_LINK_ADDED',
    linkNumber: link.linkNumber,
    cardId: link.cardId,
    playerId: link.playerId,
    instanceId: link.sourceInstanceId,
  });

  const oppId = getOpponentId(state, params.playerId);
  openResponseWindow(ctx, oppId);
  return link;
}

export function passChainPriority(ctx: EngineContext, playerId: string): void {
  const { state } = ctx;
  state.chainPassCount += 1;

  const oppId = getOpponentId(state, playerId);

  if (state.chain.length === 0) {
    // Passed on an attack/summon response window
    state.pendingPrompt = null;
    state.chainPriorityPlayerId = null;
    state.chainPassCount = 0;
    if (state.battleContext && !state.battleContext.replayPending) {
      resolveDamageStep(ctx);
    }
    return;
  }

  if (state.chainPassCount >= 2 || !playerHasAnyResponse(state, oppId)) {
    resolveChain(ctx);
    return;
  }

  state.chainPriorityPlayerId = oppId;
  state.pendingPrompt = {
    type: 'CHAIN_RESPONSE',
    waitingPlayerId: oppId,
    timeoutAt: 0,
    options: {
      chainLength: state.chain.length,
      minSpellSpeed: getMinimumRequiredSpellSpeed(state),
    },
  };
}

export function resolveChain(ctx: EngineContext): void {
  const { state, events } = ctx;
  if (state.chain.length === 0) {
    state.pendingPrompt = null;
    state.chainPriorityPlayerId = null;
    state.chainPassCount = 0;
    return;
  }

  state.pendingPrompt = null;
  state.chainPriorityPlayerId = null;
  state.chainPassCount = 0;

  const links = [...state.chain];
  events.push({ type: 'CHAIN_RESOLVING', linkCount: links.length });

  // LIFO: resolve from highest linkNumber down to 1
  for (let i = links.length - 1; i >= 0; i--) {
    const link = links[i];
    if (!link) continue;

    if (link.negated) {
      events.push({ type: 'CHAIN_LINK_NEGATED', linkNumber: link.linkNumber, cardId: link.cardId });
      appendLog(state, `Mắt xích #${link.linkNumber} (${getCardDef(link.cardId)?.name ?? link.cardId}) bị vô hiệu hóa!`);
      continue;
    }

    const source = state.cards[link.sourceInstanceId];
    if (!source) continue;

    const handler = getCardEffect(link.cardId);
    if (handler?.onActivate) {
      handler.onActivate(
        ctx,
        {
          playerId: link.playerId,
          source,
          targetInstanceIds: link.targetInstanceIds,
          choice: typeof link.meta?.choice === 'string' ? link.meta.choice : undefined,
          discardInstanceIds: Array.isArray(link.meta?.discardInstanceIds)
            ? (link.meta?.discardInstanceIds as string[])
            : undefined,
          tributeInstanceIds: Array.isArray(link.meta?.tributeInstanceIds)
            ? (link.meta?.tributeInstanceIds as string[])
            : undefined,
        },
        link,
      );
    }

    events.push({ type: 'CHAIN_LINK_RESOLVED', linkNumber: link.linkNumber, cardId: link.cardId });

    // Send Normal / Quick-Play Spells & Normal / Counter Traps to GY after resolution
    const def = getCardDef(link.cardId);
    if (
      def &&
      ((def.category === 'SPELL' && (def.subType === 'NORMAL' || def.subType === 'QUICK_PLAY')) ||
        (def.category === 'TRAP' && (def.subType === 'NORMAL' || def.subType === 'COUNTER')))
    ) {
      if (source.zone === 'SPELL_TRAP_ZONE' && !source.equippedToInstanceId) {
        // Use detach + sendToGY via registry or mark; handled inside primitives if needed
        const owner = state.players[source.ownerId];
        const ctrl = state.players[source.controllerId];
        if (ctrl && source.slotIndex !== undefined && ctrl.spellTrapZones[source.slotIndex] === source.instanceId) {
          ctrl.spellTrapZones[source.slotIndex] = null;
        }
        if (owner) {
          source.zone = 'GRAVEYARD';
          source.controllerId = source.ownerId;
          source.slotIndex = undefined;
          source.position = 'FACE_UP';
          owner.graveyard.push(source.instanceId);
          events.push({
            type: 'CARD_SENT_TO_GY',
            instanceId: source.instanceId,
            cardId: source.cardId,
            fromZone: 'SPELL_TRAP_ZONE',
          });
        }
      }
    }
  }

  state.chain = [];

  // After chain resolves, if battleContext is active, check Battle Replay then resolve Damage Step
  if (state.battleContext && !state.winnerId) {
    const replayTriggered = checkBattleReplay(ctx);
    if (!replayTriggered && state.battleContext && !state.battleContext.replayPending) {
      resolveDamageStep(ctx);
    }
  }
}
