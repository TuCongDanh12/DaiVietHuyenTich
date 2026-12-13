import type { CardInstance } from '../types/card.js';
import type {
  GameState,
  HiddenCardStub,
  SanitizedGameState,
  SanitizedPlayerState,
  VisibleOrHiddenCard,
} from '../types/gameState.js';

function isFaceDownOnField(card: CardInstance): boolean {
  return card.position === 'FACE_DOWN_DEF' || card.position === 'FACE_DOWN';
}

function toHiddenStub(card: CardInstance): HiddenCardStub {
  return {
    instanceId: card.instanceId,
    hidden: true,
    ownerId: card.ownerId,
    controllerId: card.controllerId,
    zone: card.zone,
    slotIndex: card.slotIndex,
    position: card.position,
  };
}

export function sanitizeGameStateForPlayer(state: GameState, viewerId: string): SanitizedGameState {
  const sanitizedPlayers: Record<string, SanitizedPlayerState> = {};
  const visibleCards: Record<string, VisibleOrHiddenCard> = {};

  for (const pid of state.playerOrder) {
    const p = state.players[pid];
    if (!p) continue;
    const isViewer = pid === viewerId;

    // Never expose deck order even to the viewer (anti-peek in DevTools!)
    sanitizedPlayers[pid] = {
      playerId: p.playerId,
      displayName: p.displayName,
      lp: p.lp,
      normalSummonsRemaining: p.normalSummonsRemaining,
      deckCount: p.deck.length,
      extraDeckCount: p.extraDeck.length,
      extraDeck: isViewer ? [...p.extraDeck] : undefined,
      hand: [...p.hand],
      monsterZones: [...p.monsterZones],
      spellTrapZones: [...p.spellTrapZones],
      fieldZone: p.fieldZone,
      graveyard: [...p.graveyard],
      banished: [...p.banished],
      lockedMonsterSlots: { ...p.lockedMonsterSlots },
      usedOncePerTurnEffects: isViewer ? [...p.usedOncePerTurnEffects] : [],
      usedOncePerDuelEffects: isViewer ? [...p.usedOncePerDuelEffects] : [],
    };
  }

  for (const [instanceId, card] of Object.entries(state.cards)) {
    // 1. Deck cards are completely hidden from everyone
    if (card.zone === 'DECK') {
      continue;
    }
    // 2. Extra deck is visible only to its owner
    if (card.zone === 'EXTRA_DECK') {
      if (card.ownerId === viewerId) {
        visibleCards[instanceId] = structuredClone(card);
      }
      continue;
    }
    // 3. Hand cards of opponent are hidden stubs (preserve instanceId so UI can render card backs)
    if (card.zone === 'HAND' && card.controllerId !== viewerId) {
      visibleCards[instanceId] = toHiddenStub(card);
      continue;
    }
    // 4. Face-down cards on opponent's field are hidden stubs
    if (
      (card.zone === 'MONSTER_ZONE' || card.zone === 'SPELL_TRAP_ZONE' || card.zone === 'FIELD_ZONE') &&
      card.controllerId !== viewerId &&
      isFaceDownOnField(card)
    ) {
      visibleCards[instanceId] = toHiddenStub(card);
      continue;
    }

    // Otherwise, visible!
    visibleCards[instanceId] = structuredClone(card);
  }

  // Also ensure pendingPrompt doesn't leak opponent's private options if viewer != waitingPlayerId
  let prompt = state.pendingPrompt ? structuredClone(state.pendingPrompt) : null;
  if (prompt && prompt.waitingPlayerId !== viewerId) {
    prompt = {
      type: prompt.type,
      waitingPlayerId: prompt.waitingPlayerId,
      timeoutAt: prompt.timeoutAt,
      options: {},
    };
  }

  return {
    matchId: state.matchId,
    viewerId,
    turnNumber: state.turnNumber,
    activePlayerId: state.activePlayerId,
    firstPlayerId: state.firstPlayerId,
    phase: state.phase,
    players: sanitizedPlayers,
    playerOrder: [...state.playerOrder] as [string, string],
    cards: visibleCards,
    chain: structuredClone(state.chain),
    chainPriorityPlayerId: state.chainPriorityPlayerId,
    pendingPrompt: prompt,
    battleContext: state.battleContext ? structuredClone(state.battleContext) : null,
    trapsDisabledThisBattlePhase: state.trapsDisabledThisBattlePhase,
    lastActionWindow: state.lastActionWindow ? structuredClone(state.lastActionWindow) : null,
    winnerId: state.winnerId,
    winReason: state.winReason,
    log: structuredClone(state.log),
  };
}
