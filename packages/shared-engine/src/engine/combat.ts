import type { CardInstance } from '../types/card.js';
import type { GameState } from '../types/gameState.js';
import { getCardDef } from '../data/registry.js';
import { getCardEffect, type EngineContext } from './effectRegistry.js';
import { appendLog } from './init.js';
import {
  addModifier,
  countPlayerMonsters,
  destroyCard,
  getOpponentId,
  healLP,
  inflictDamage,
} from './primitives.js';
import {
  computeEffectiveStats,
  getElementCombatBonus,
  hasFaceUpCardId,
  isCardFaceUp,
} from './stats.js';

export function canDeclareAttack(
  state: GameState,
  playerId: string,
  attackerInstanceId: string,
  targetInstanceId: string | null,
): string | null {
  if (state.winnerId) return 'Trận đấu đã kết thúc.';
  if (state.activePlayerId !== playerId) return 'Chưa tới lượt của bạn.';
  if (state.phase !== 'BATTLE') return 'Chỉ có thể tấn công trong Battle Phase.';
  if (state.turnNumber === 1) return 'Không được tấn công trong Lượt 1.';
  if (state.pendingPrompt || state.chain.length > 0) return 'Đang chờ xử lý chuỗi hoặc lựa chọn.';

  const attacker = state.cards[attackerInstanceId];
  if (!attacker || attacker.zone !== 'MONSTER_ZONE' || attacker.controllerId !== playerId) {
    return 'Nhân vật tấn công không hợp lệ.';
  }
  if (attacker.position !== 'FACE_UP_ATK') {
    return 'Nhân vật phải ở thế Công ngửa mới được tấn công.';
  }
  if (attacker.attacksRemaining <= 0) {
    return 'Nhân vật này đã hết lượt tấn công trong lượt này.';
  }

  const attStats = computeEffectiveStats(state, attackerInstanceId);
  if (attStats.cannotAttack) {
    return 'Nhân vật này đang bị khóa tấn công.';
  }

  const oppId = getOpponentId(state, playerId);
  const opp = state.players[oppId];
  if (!opp) return 'Không tìm thấy đối thủ.';

  const oppMonsters = opp.monsterZones
    .map((id) => (id ? state.cards[id] : undefined))
    .filter((c): c is CardInstance => Boolean(c));

  if (targetInstanceId === null) {
    if (oppMonsters.length === 0) return null;
    if (attStats.canDirectAttack && !attacker.cannotDirectAttack) return null;
    return 'Đối thủ vẫn còn Nhân vật trên sân, không thể tấn công trực tiếp.';
  }

  const target = state.cards[targetInstanceId];
  if (!target || target.zone !== 'MONSTER_ZONE' || target.controllerId !== oppId) {
    return 'Mục tiêu tấn công không hợp lệ.';
  }

  const targetStats = computeEffectiveStats(state, targetInstanceId);
  if (targetStats.cannotBeTargeted) {
    return 'Mục tiêu này không thể bị chọn làm mục tiêu tấn công.';
  }

  return null;
}

export function declareAttack(
  ctx: EngineContext,
  playerId: string,
  attackerInstanceId: string,
  targetInstanceId: string | null,
): void {
  const { state, events } = ctx;
  const attacker = state.cards[attackerInstanceId];
  if (!attacker) return;

  const oppId = getOpponentId(state, playerId);
  const target = targetInstanceId ? (state.cards[targetInstanceId] ?? null) : null;

  attacker.attacksRemaining = Math.max(0, attacker.attacksRemaining - 1);
  attacker.hasAttackedThisTurn = true;

  state.battleContext = {
    attackerInstanceId,
    targetInstanceId,
    replayPending: false,
    attackNegated: false,
  };
  state.opponentMonsterCountAtAttackDeclare = countPlayerMonsters(state, oppId);
  state.lastActionWindow = {
    kind: 'ATTACK',
    triggerPlayerId: playerId,
    relatedInstanceIds: [attackerInstanceId, ...(targetInstanceId ? [targetInstanceId] : [])],
  };

  events.push({ type: 'ATTACK_DECLARED', attackerInstanceId, targetInstanceId });
  const attName = attacker.tokenOverride?.name ?? getCardDef(attacker.cardId)?.name ?? attacker.cardId;
  const targetName = target ? (target.tokenOverride?.name ?? getCardDef(target.cardId)?.name ?? 'Bài úp') : 'Trực tiếp LP';
  appendLog(state, `${attName} tuyên bố tấn công ${targetName}!`, playerId);

  // Trigger ON_ATTACK_DECLARE on attacker
  const attHandler = getCardEffect(attacker.cardId);
  if (attHandler?.onAttackDeclare && !attacker.isNegated) {
    attHandler.onAttackDeclare(ctx, attacker, target);
  }

  // Trigger ON_BEING_ATTACKED on target or equip
  if (target && isCardFaceUp(target) && !target.isNegated) {
    const defHandler = getCardEffect(target.cardId);
    if (defHandler?.onBeingAttacked) {
      defHandler.onBeingAttacked(ctx, target, attacker);
    }
    for (const eqId of target.attachedInstanceIds) {
      const eq = state.cards[eqId];
      if (eq && !eq.isNegated) {
        const eqHandler = getCardEffect(eq.cardId);
        eqHandler?.onEquipBeingAttacked?.(ctx, eq, target, attacker);
      }
    }
  }
}

export function checkBattleReplay(ctx: EngineContext): boolean {
  const { state } = ctx;
  const bc = state.battleContext;
  if (!bc || bc.attackNegated) return false;

  const attacker = state.cards[bc.attackerInstanceId];
  if (!attacker || attacker.zone !== 'MONSTER_ZONE' || attacker.position !== 'FACE_UP_ATK') {
    state.battleContext = null;
    state.opponentMonsterCountAtAttackDeclare = null;
    return false;
  }

  const oppId = getOpponentId(state, attacker.controllerId);
  const currentOppMonsters = countPlayerMonsters(state, oppId);
  const prevCount = state.opponentMonsterCountAtAttackDeclare;

  const targetStillValid =
    bc.targetInstanceId === null
      ? currentOppMonsters === 0 || computeEffectiveStats(state, attacker.instanceId).canDirectAttack
      : (() => {
          const t = state.cards[bc.targetInstanceId];
          return Boolean(t && t.zone === 'MONSTER_ZONE' && t.controllerId === oppId);
        })();

  if ((prevCount !== null && currentOppMonsters !== prevCount) || !targetStillValid) {
    bc.replayPending = true;
    state.pendingPrompt = {
      type: 'BATTLE_REPLAY',
      waitingPlayerId: attacker.controllerId,
      timeoutAt: 0,
      options: {
        attackerInstanceId: attacker.instanceId,
      },
    };
    appendLog(state, 'Số lượng Nhân vật trên sân đối thủ thay đổi — kích hoạt Battle Replay!');
    return true;
  }

  return false;
}

function canBeDestroyedInBattle(
  ctx: EngineContext,
  defender: CardInstance,
  attacker: CardInstance,
): boolean {
  const { state } = ctx;
  const attStats = computeEffectiveStats(state, attacker.instanceId);

  // CHAR_074 Trâu Vàng: Miễn nhiễm phá hủy bởi bài hệ MA
  if (defender.cardId === 'CHAR_074' && !defender.isNegated && attStats.element === 'MA') {
    appendLog(state, 'Trâu Vàng miễn nhiễm phá hủy bởi bài hệ MA!');
    return false;
  }

  // CHAR_003 Sơn Tinh: Miễn nhiễm bài THUY
  if (defender.cardId === 'CHAR_003' && !defender.isNegated && attStats.element === 'THUY') {
    appendLog(state, 'Sơn Tinh miễn nhiễm bài hệ Thủy!');
    return false;
  }

  // CHAR_005 Chử Đồng Tử: Miễn nhiễm phá hủy giao tranh lần đầu mỗi lượt
  if (defender.cardId === 'CHAR_005' && !defender.isNegated && !defender.battleDestroyImmuneUsedThisTurn) {
    defender.battleDestroyImmuneUsedThisTurn = true;
    appendLog(state, 'Chử Đồng Tử miễn nhiễm phá hủy giao tranh lần đầu trong lượt!');
    return false;
  }

  // CHAR_058 Kiều Nguyệt Nga bảo vệ CHAR_057 Lục Vân Tiên lần đầu mỗi lượt
  if (
    defender.cardId === 'CHAR_057' &&
    !defender.battleDestroyImmuneUsedThisTurn &&
    hasFaceUpCardId(state, defender.controllerId, 'CHAR_058')
  ) {
    defender.battleDestroyImmuneUsedThisTurn = true;
    appendLog(state, 'Kiều Nguyệt Nga bảo vệ Lục Vân Tiên khỏi bị phá hủy!');
    return false;
  }

  // CHAR_060 Từ Hải: Lần đầu mỗi lượt bị phá hủy trong giao tranh: giữ nguyên trên sân ở thế Công và giảm sát thương nhận vào về 0
  if (defender.cardId === 'CHAR_060' && !defender.isNegated && !defender.battleDestroyImmuneUsedThisTurn) {
    defender.battleDestroyImmuneUsedThisTurn = true;
    defender.position = 'FACE_UP_ATK';
    appendLog(state, 'Từ Hải hiên ngang đứng vững (miễn nhiễm phá hủy lần đầu mỗi lượt)!');
    return false;
  }

  return true;
}

export function resolveDamageStep(ctx: EngineContext): void {
  const { state, events } = ctx;
  const bc = state.battleContext;
  if (!bc) return;

  if (bc.attackNegated) {
    appendLog(state, 'Đòn tấn công đã bị hóa giải!');
    state.battleContext = null;
    state.opponentMonsterCountAtAttackDeclare = null;
    return;
  }

  const attacker = state.cards[bc.attackerInstanceId];
  if (!attacker || attacker.zone !== 'MONSTER_ZONE' || attacker.position !== 'FACE_UP_ATK') {
    state.battleContext = null;
    state.opponentMonsterCountAtAttackDeclare = null;
    return;
  }

  const effectiveTargetId = bc.redirectedTargetId !== undefined ? bc.redirectedTargetId : bc.targetInstanceId;
  const oppId = getOpponentId(state, attacker.controllerId);
  const attStats = computeEffectiveStats(state, attacker.instanceId);

  if (effectiveTargetId === null) {
    // Direct Attack
    let dmg = attStats.atk;
    // CHAR_019 Triệu Quang Phục: gây nửa sát thương nếu đối thủ vẫn còn quái trên sân
    if (attacker.cardId === 'CHAR_019' && countPlayerMonsters(state, oppId) > 0) {
      dmg = Math.floor(dmg / 2);
    }

    events.push({
      type: 'DAMAGE_CALCULATED',
      attackerInstanceId: attacker.instanceId,
      targetInstanceId: null,
      attackerAtk: dmg,
      targetStat: 0,
      elementBonus: 0,
      lpDamageToAttacker: 0,
      lpDamageToDefender: dmg,
    });

    if (dmg > 0) {
      inflictDamage(ctx, oppId, dmg, 'Tấn công trực tiếp', attacker.controllerId);
      // CHAR_086 Ma Lai: Khi gây sát thương chiến đấu cho LP đối thủ: hồi lại đúng lượng LP đó
      if (attacker.cardId === 'CHAR_086' && !attacker.isNegated) {
        healLP(ctx, attacker.controllerId, dmg, 'Ma Lai hút sinh lực');
      }
      state.lastActionWindow = {
        kind: 'DAMAGE',
        triggerPlayerId: attacker.controllerId,
        relatedInstanceIds: [attacker.instanceId],
        damageAmount: dmg,
      };
    }

    state.battleContext = null;
    state.opponentMonsterCountAtAttackDeclare = null;
    return;
  }

  const defender = state.cards[effectiveTargetId];
  if (!defender || defender.zone !== 'MONSTER_ZONE') {
    state.battleContext = null;
    state.opponentMonsterCountAtAttackDeclare = null;
    return;
  }

  let flippedThisDamageStep = false;
  if (defender.position === 'FACE_DOWN_DEF') {
    defender.position = 'FACE_UP_DEF';
    flippedThisDamageStep = true;
    events.push({
      type: 'CARD_FLIPPED',
      instanceId: defender.instanceId,
      cardId: defender.cardId,
      newPosition: 'FACE_UP_DEF',
    });
  }

  // Damage Calc temporary bonuses
  const atkBonusRef = { attackerBonus: 0, defenderBonus: 0 };
  const attHandler = getCardEffect(attacker.cardId);
  if (!attacker.isNegated) {
    attHandler?.onDamageCalc?.(ctx, attacker, defender, atkBonusRef);
    for (const eqId of attacker.attachedInstanceIds) {
      const eq = state.cards[eqId];
      if (eq && !eq.isNegated) {
        getCardEffect(eq.cardId)?.onEquipAttack?.(ctx, eq, attacker, defender, atkBonusRef);
      }
    }
  }

  if (!defender.isNegated) {
    const defHandler = getCardEffect(defender.cardId);
    defHandler?.onDamageCalc?.(ctx, attacker, defender, atkBonusRef);
  }

  const attStatsAfter = computeEffectiveStats(state, attacker.instanceId);
  const defStatsAfter = computeEffectiveStats(state, defender.instanceId);
  const elementBonus = getElementCombatBonus(attStatsAfter.element, defStatsAfter.element);

  const finalAttAtk = Math.max(0, attStatsAfter.atk + atkBonusRef.attackerBonus + elementBonus);
  const finalDefAtk = Math.max(0, defStatsAfter.atk + atkBonusRef.defenderBonus);
  const finalDefDef = Math.max(0, defStatsAfter.def + atkBonusRef.defenderBonus);

  let lpDamageToAttacker = 0;
  let lpDamageToDefender = 0;
  let destroyAttacker = false;
  let destroyDefender = false;

  if (defender.position === 'FACE_UP_ATK') {
    if (finalAttAtk > finalDefAtk) {
      lpDamageToDefender = finalAttAtk - finalDefAtk;
      destroyDefender = true;
    } else if (finalAttAtk < finalDefAtk) {
      lpDamageToAttacker = finalDefAtk - finalAttAtk;
      destroyAttacker = true;
    } else if (finalAttAtk > 0) {
      destroyAttacker = true;
      destroyDefender = true;
    }

    events.push({
      type: 'DAMAGE_CALCULATED',
      attackerInstanceId: attacker.instanceId,
      targetInstanceId: defender.instanceId,
      attackerAtk: finalAttAtk,
      targetStat: finalDefAtk,
      elementBonus,
      lpDamageToAttacker,
      lpDamageToDefender,
    });
  } else {
    // FACE_UP_DEF
    if (finalAttAtk > finalDefDef) {
      destroyDefender = true;
      if (attStatsAfter.piercing) {
        lpDamageToDefender = finalAttAtk - finalDefDef;
      }
    } else if (finalAttAtk < finalDefDef) {
      lpDamageToAttacker = finalDefDef - finalAttAtk;
    }

    events.push({
      type: 'DAMAGE_CALCULATED',
      attackerInstanceId: attacker.instanceId,
      targetInstanceId: defender.instanceId,
      attackerAtk: finalAttAtk,
      targetStat: finalDefDef,
      elementBonus,
      lpDamageToAttacker,
      lpDamageToDefender,
    });
  }

  // CHAR_060 Từ Hải reduces battle damage to 0 on first destruction attempt
  if (
    destroyDefender &&
    defender.cardId === 'CHAR_060' &&
    !defender.isNegated &&
    !defender.battleDestroyImmuneUsedThisTurn
  ) {
    lpDamageToDefender = 0;
  }

  if (lpDamageToDefender > 0) {
    inflictDamage(ctx, defender.controllerId, lpDamageToDefender, 'Giao tranh', attacker.controllerId);
    if (attacker.cardId === 'CHAR_086' && !attacker.isNegated) {
      healLP(ctx, attacker.controllerId, lpDamageToDefender, 'Ma Lai hút sinh lực');
    }
  }
  if (lpDamageToAttacker > 0) {
    inflictDamage(ctx, attacker.controllerId, lpDamageToAttacker, 'Phản sát thương phòng thủ', defender.controllerId);
  }

  let defenderActuallyDestroyed = false;
  if (destroyDefender && canBeDestroyedInBattle(ctx, defender, attacker)) {
    defenderActuallyDestroyed = destroyCard(ctx, defender.instanceId, 'BATTLE', attacker.controllerId);
  }
  if (destroyAttacker && canBeDestroyedInBattle(ctx, attacker, defender)) {
    destroyCard(ctx, attacker.instanceId, 'BATTLE', defender.controllerId);
  }

  // ON_FLIP triggers after damage calculation (unless attacker is CHAR_040 Bùi Thị Xuân)
  if (flippedThisDamageStep && attacker.cardId !== 'CHAR_040' && !defender.isNegated) {
    const defHandler = getCardEffect(defender.cardId);
    defHandler?.onFlip?.(ctx, defender);
  }

  // ON_DESTROY_ENEMY
  if (defenderActuallyDestroyed && attacker.zone === 'MONSTER_ZONE' && !attacker.isNegated) {
    attHandler?.onDestroyEnemy?.(ctx, attacker, defender);
    for (const eqId of attacker.attachedInstanceIds) {
      const eq = state.cards[eqId];
      if (eq && !eq.isNegated) {
        getCardEffect(eq.cardId)?.onEquipDestroyEnemy?.(ctx, eq, attacker, defender);
      }
    }
  }

  // CHAR_089 Rắn Hổ Mây Khổng Lồ: Nhân vật giao chiến mà còn sống sẽ mất 600 ATK mỗi Standby
  if (attacker.cardId === 'CHAR_089' && !attacker.isNegated && defender.zone === 'MONSTER_ZONE') {
    defender.counters.ranHoMayPoison = 1;
  }
  if (defender.cardId === 'CHAR_089' && !defender.isNegated && attacker.zone === 'MONSTER_ZONE') {
    attacker.counters.ranHoMayPoison = 1;
  }

  // Cleanup END_OF_DAMAGE_STEP modifiers
  for (const card of Object.values(state.cards)) {
    card.modifiers = card.modifiers.filter((m) => m.expiresAt !== 'END_OF_DAMAGE_STEP');
  }

  if (lpDamageToDefender > 0 || lpDamageToAttacker > 0) {
    state.lastActionWindow = {
      kind: 'DAMAGE',
      triggerPlayerId: attacker.controllerId,
      relatedInstanceIds: [attacker.instanceId, defender.instanceId],
      damageAmount: Math.max(lpDamageToDefender, lpDamageToAttacker),
    };
  }

  // Clean up any stray temp modifier
  void addModifier;

  state.battleContext = null;
  state.opponentMonsterCountAtAttackDeclare = null;
}
