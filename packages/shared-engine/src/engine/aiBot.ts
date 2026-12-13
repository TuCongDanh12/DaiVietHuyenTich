import { getCardDef } from '../data/registry.js';
import type { GameAction } from '../types/actions.js';
import type { CardInstance } from '../types/card.js';
import type { GameState } from '../types/gameState.js';
import { canActivateInResponse } from './chain.js';
import { canDeclareAttack } from './combat.js';
import { getCardEffect } from './effectRegistry.js';
import { getEmptyMonsterSlot, getEmptySpellTrapSlot, getOpponentId } from './primitives.js';
import { getRequiredTributes } from './reducer.js';
import { computeEffectiveStats, isCardFaceUp } from './stats.js';

/**
 * Computes the next tactical GameAction for an AI-controlled player in Solo Test mode.
 */
export function chooseAiAction(state: GameState, botPlayerId: string): GameAction | null {
  if (state.winnerId) return null;
  const bot = state.players[botPlayerId];
  const oppId = getOpponentId(state, botPlayerId);
  const opp = state.players[oppId];
  if (!bot || !opp) return null;

  // 1. Handle pending prompts
  if (state.pendingPrompt) {
    if (state.pendingPrompt.waitingPlayerId !== botPlayerId) return null;

    if (state.pendingPrompt.type === 'DISCARD_TO_HAND_LIMIT') {
      const count = Number(state.pendingPrompt.options.requiredDiscardCount ?? 0);
      const sorted = [...bot.hand].sort((a, b) => {
        const da = getCardDef(state.cards[a]?.cardId ?? '');
        const db = getCardDef(state.cards[b]?.cardId ?? '');
        return (da?.baseAtk ?? 0) - (db?.baseAtk ?? 0);
      });
      return {
        type: 'RESPOND_PROMPT',
        playerId: botPlayerId,
        selectedIds: sorted.slice(0, count),
      };
    }

    if (state.pendingPrompt.type === 'BATTLE_REPLAY') {
      const oppMonsters = opp.monsterZones.filter((id): id is string => id !== null);
      if (oppMonsters.length === 0) {
        return { type: 'BATTLE_REPLAY_CHOICE', playerId: botPlayerId, targetInstanceId: null };
      }
      const attId = String(state.pendingPrompt.options.attackerInstanceId ?? '');
      const attAtk = computeEffectiveStats(state, attId).atk;
      const target = oppMonsters.find((id) => {
        const st = computeEffectiveStats(state, id);
        return state.cards[id]?.position === 'FACE_UP_ATK' && st.atk < attAtk;
      });
      return {
        type: 'BATTLE_REPLAY_CHOICE',
        playerId: botPlayerId,
        targetInstanceId: target ?? 'CANCEL',
      };
    }

    if (state.pendingPrompt.type === 'CHAIN_RESPONSE') {
      // Do not chain onto our own latest chain link
      const topLink = state.chain[state.chain.length - 1];
      if (topLink && topLink.playerId === botPlayerId) {
        return { type: 'CHAIN_PASS', playerId: botPlayerId };
      }
      // Activate eligible trap or hand trap when threatened
      for (const stId of bot.spellTrapZones) {
        if (!stId) continue;
        const c = state.cards[stId];
        const d = c ? getCardDef(c.cardId) : undefined;
        if (c && d?.category === 'TRAP' && canActivateInResponse(state, c, botPlayerId)) {
          return { type: 'ACTIVATE_TRAP', playerId: botPlayerId, instanceId: c.instanceId };
        }
      }
      for (const hId of bot.hand) {
        const c = state.cards[hId];
        const d = c ? getCardDef(c.cardId) : undefined;
        if (c && d?.tags.includes('HAND_TRAP') && canActivateInResponse(state, c, botPlayerId)) {
          return { type: 'ACTIVATE_EFFECT', playerId: botPlayerId, instanceId: c.instanceId };
        }
      }
      return { type: 'CHAIN_PASS', playerId: botPlayerId };
    }
  }

  if (state.activePlayerId !== botPlayerId) return null;

  // 2. Non-interactive phases advance automatically
  if (state.phase === 'DRAW' || state.phase === 'STANDBY' || state.phase === 'END') {
    return { type: 'ADVANCE_PHASE', playerId: botPlayerId };
  }

  // 3. MAIN_1: Play Field Spell, Summon/Tribute, Special Summon, Equips, Set Traps
  if (state.phase === 'MAIN_1') {
    // 3a. Activate Field Spell if none active
    if (!bot.fieldZone) {
      const fieldId = bot.hand.find((id) => getCardDef(state.cards[id]?.cardId ?? '')?.subType === 'FIELD');
      if (fieldId) {
        return { type: 'ACTIVATE_SPELL', playerId: botPlayerId, instanceId: fieldId };
      }
    }

    // 3b. Special summon from hand if eligible
    if (getEmptyMonsterSlot(state, botPlayerId) !== null) {
      for (const hId of bot.hand) {
        const c = state.cards[hId];
        if (!c) continue;
        const handler = getCardEffect(c.cardId);
        if (handler?.canSpecialSummonFromHand?.(state, c)) {
          return { type: 'SPECIAL_SUMMON', playerId: botPlayerId, instanceId: c.instanceId };
        }
      }
    }

    // 3c. Normal Summon strongest affordable character
    if (bot.normalSummonsRemaining > 0) {
      const botMonsters = bot.monsterZones
        .map((id) => (id ? state.cards[id] : undefined))
        .filter((c): c is CardInstance => Boolean(c));

      const handChars = bot.hand
        .map((id) => state.cards[id])
        .filter((c): c is CardInstance => {
          if (!c) return false;
          return getCardDef(c.cardId)?.category === 'CHARACTER';
        })
        .sort((a, b) => (getCardDef(b.cardId)?.baseAtk ?? 0) - (getCardDef(a.cardId)?.baseAtk ?? 0));

      for (const candidate of handChars) {
        const req = getRequiredTributes(state, candidate, botPlayerId);
        if (req === 0 && getEmptyMonsterSlot(state, botPlayerId) !== null) {
          const def = getCardDef(candidate.cardId);
          if ((def?.baseDef ?? 0) > (def?.baseAtk ?? 0) + 400) {
            return { type: 'SET_MONSTER', playerId: botPlayerId, instanceId: candidate.instanceId };
          }
          return { type: 'NORMAL_SUMMON', playerId: botPlayerId, instanceId: candidate.instanceId };
        }
        if (req > 0 && botMonsters.length >= req) {
          const sortedTributes = [...botMonsters]
            .filter((m) => !computeEffectiveStats(state, m.instanceId).cannotBeTributed)
            .sort((a, b) => computeEffectiveStats(state, a.instanceId).atk - computeEffectiveStats(state, b.instanceId).atk);
          const candAtk = getCardDef(candidate.cardId)?.baseAtk ?? 0;
          const topTribAtk = sortedTributes[req - 1]
            ? computeEffectiveStats(state, sortedTributes[req - 1]!.instanceId).atk
            : 9999;
          if (sortedTributes.length >= req && candAtk > topTribAtk) {
            return {
              type: 'NORMAL_SUMMON',
              playerId: botPlayerId,
              instanceId: candidate.instanceId,
              tributeInstanceIds: sortedTributes.slice(0, req).map((m) => m.instanceId),
            };
          }
        }
      }
    }

    // 3d. Activate beneficial Normal / Equip Spells
    for (const hId of bot.hand) {
      const c = state.cards[hId];
      const def = c ? getCardDef(c.cardId) : undefined;
      if (!c || !def || def.category !== 'SPELL') continue;
      if (def.subType === 'FIELD') continue;
      if (getEmptySpellTrapSlot(state, botPlayerId) === null) break;
      const handler = getCardEffect(c.cardId);
      if (!handler?.canActivate || handler.canActivate(state, { playerId: botPlayerId, source: c }) === null) {
        return { type: 'ACTIVATE_SPELL', playerId: botPlayerId, instanceId: c.instanceId };
      }
    }

    // 3e. Activate ignition monster effects once
    for (const mId of bot.monsterZones) {
      if (!mId) continue;
      const c = state.cards[mId];
      if (!c || !isCardFaceUp(c) || c.isNegated) continue;
      const handler = getCardEffect(c.cardId);
      if (handler?.onActivate && handler.canActivate?.(state, { playerId: botPlayerId, source: c }) === null) {
        return { type: 'ACTIVATE_EFFECT', playerId: botPlayerId, instanceId: c.instanceId };
      }
    }

    // 3f. Set Traps
    const trapId = bot.hand.find((id) => getCardDef(state.cards[id]?.cardId ?? '')?.category === 'TRAP');
    if (trapId && getEmptySpellTrapSlot(state, botPlayerId) !== null) {
      return { type: 'SET_SPELL_TRAP', playerId: botPlayerId, instanceId: trapId };
    }

    return { type: 'ADVANCE_PHASE', playerId: botPlayerId };
  }

  // 4. BATTLE PHASE: Attack favorably
  if (state.phase === 'BATTLE') {
    const oppMonsters = opp.monsterZones
      .map((id) => (id ? state.cards[id] : undefined))
      .filter((c): c is CardInstance => Boolean(c));

    for (const mId of bot.monsterZones) {
      if (!mId) continue;
      const attacker = state.cards[mId];
      if (!attacker || attacker.position !== 'FACE_UP_ATK' || attacker.attacksRemaining <= 0) continue;

      // Direct attack check
      if (canDeclareAttack(state, botPlayerId, attacker.instanceId, null) === null) {
        return {
          type: 'DECLARE_ATTACK',
          playerId: botPlayerId,
          attackerInstanceId: attacker.instanceId,
          targetInstanceId: null,
        };
      }

      const attAtk = computeEffectiveStats(state, attacker.instanceId).atk;
      // Pick weakest beatable target (or face-down if attAtk >= 1600)
      let bestTarget: CardInstance | null = null;
      let bestScore = -9999;

      for (const target of oppMonsters) {
        if (canDeclareAttack(state, botPlayerId, attacker.instanceId, target.instanceId) !== null) continue;
        const tStat = computeEffectiveStats(state, target.instanceId);
        if (target.position === 'FACE_DOWN_DEF') {
          if (attAtk >= 1600 && 500 > bestScore) {
            bestScore = 500;
            bestTarget = target;
          }
        } else if (target.position === 'FACE_UP_ATK') {
          if (attAtk >= tStat.atk && attAtk - tStat.atk > bestScore) {
            bestScore = attAtk - tStat.atk;
            bestTarget = target;
          }
        } else {
          if (attAtk > tStat.def && 300 > bestScore) {
            bestScore = 300;
            bestTarget = target;
          }
        }
      }

      if (bestTarget) {
        return {
          type: 'DECLARE_ATTACK',
          playerId: botPlayerId,
          attackerInstanceId: attacker.instanceId,
          targetInstanceId: bestTarget.instanceId,
        };
      }
    }

    return { type: 'ADVANCE_PHASE', playerId: botPlayerId };
  }

  // 5. MAIN_2 -> Advance to END
  return { type: 'ADVANCE_PHASE', playerId: botPlayerId };
}
