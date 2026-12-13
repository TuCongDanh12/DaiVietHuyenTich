import { getCardDef } from '../../data/registry.js';
import type { CardInstance } from '../../types/card.js';
import type { GameState } from '../../types/gameState.js';
import { registerCardEffect, type EngineContext } from '../effectRegistry.js';
import { appendLog } from '../init.js';
import {
  addCounter,
  addModifier,
  banishCard,
  bounceToHand,
  changePosition,
  destroyCard,
  discardRandomCards,
  drawCards,
  getEmptyMonsterSlot,
  getOpponentId,
  healLP,
  inflictDamage,
  lockMonsterSlot,
  negateEffect,
  removeNegativeModifiers,
  scheduleDelayedEffect,
  searchDeck,
  sendToGraveyard,
  shuffleIntoDeck,
  spawnToken,
  specialSummon,
  stealControl,
} from '../primitives.js';
import { flipCoin } from '../rng.js';
import {
  computeEffectiveStats,
  countFaceUpOnField,
  getEffectiveAlignment,
  getEffectiveElement,
  hasFaceUpCardId,
  isCardFaceUp,
} from '../stats.js';

function optKey(source: CardInstance, tag = 'ACT'): string {
  return `${source.instanceId}:${tag}`;
}

function checkOPT(state: GameState, playerId: string, source: CardInstance, tag = 'ACT'): string | null {
  const p = state.players[playerId];
  if (!p) return 'Người chơi không hợp lệ.';
  if (p.usedOncePerTurnEffects.includes(optKey(source, tag))) {
    return 'Hiệu ứng này chỉ dùng 1 lần mỗi lượt.';
  }
  return null;
}

function markOPT(state: GameState, playerId: string, source: CardInstance, tag = 'ACT'): void {
  const p = state.players[playerId];
  if (p) p.usedOncePerTurnEffects.push(optKey(source, tag));
}

function getOpponentMonsters(state: GameState, playerId: string, faceUpOnly = false): CardInstance[] {
  const opp = state.players[getOpponentId(state, playerId)];
  if (!opp) return [];
  return opp.monsterZones
    .map((id) => (id ? state.cards[id] : undefined))
    .filter((c): c is CardInstance => Boolean(c && (!faceUpOnly || isCardFaceUp(c))));
}

function getOpponentSpellsTraps(state: GameState, playerId: string): CardInstance[] {
  const opp = state.players[getOpponentId(state, playerId)];
  if (!opp) return [];
  const res: CardInstance[] = [];
  for (const id of opp.spellTrapZones) {
    if (id && state.cards[id]) res.push(state.cards[id]!);
  }
  if (opp.fieldZone && state.cards[opp.fieldZone]) res.push(state.cards[opp.fieldZone]!);
  return res;
}

function getOwnMonsters(state: GameState, playerId: string): CardInstance[] {
  const p = state.players[playerId];
  if (!p) return [];
  return p.monsterZones
    .map((id) => (id ? state.cards[id] : undefined))
    .filter((c): c is CardInstance => Boolean(c));
}

function pickTarget(
  state: GameState,
  targetIds: string[] | undefined,
  candidates: CardInstance[],
): CardInstance | undefined {
  if (targetIds && targetIds[0]) {
    const chosen = candidates.find((c) => c.instanceId === targetIds[0]);
    if (chosen) return chosen;
  }
  return candidates[0];
}

export function registerAllCharacterEffects(): void {
  // CHAR_001 Lạc Long Quân
  registerCardEffect('CHAR_001', {
    getTributeRequirement: (state, card) => {
      const p = state.players[card.controllerId];
      if (!p) return 3;
      const mons = getOwnMonsters(state, card.controllerId);
      const hasThuy = mons.some((m) => getEffectiveElement(m) === 'THUY');
      const hasThan = mons.some((m) => getEffectiveElement(m) === 'THAN');
      if (hasThuy && hasThan) return 2;
      return 3;
    },
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      if (!hasFaceUpCardId(state, playerId, 'CHAR_002')) {
        return 'Cần có Âu Cơ trên sân để gọi Token Con Rồng.';
      }
      if (getEmptyMonsterSlot(state, playerId) === null) return 'Sân Nhân vật đã đầy.';
      return null;
    },
    onActivate: (ctx, { playerId, source }) => {
      markOPT(ctx.state, playerId, source);
      spawnToken(ctx, playerId, {
        name: 'Con Rồng',
        element: 'THUY',
        alignment: 'THIEN',
        atk: 1000,
        def: 1000,
      });
    },
  });

  // CHAR_002 Âu Cơ
  registerCardEffect('CHAR_002', {
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      const thienCount = countFaceUpOnField(state, playerId, (c) => getEffectiveAlignment(c) === 'THIEN');
      if (thienCount < 2) return 'Cần ít nhất 2 bài THIEN trên sân.';
      return null;
    },
    onActivate: (ctx, { playerId, source }) => {
      markOPT(ctx.state, playerId, source);
      healLP(ctx, playerId, 800, 'Âu Cơ');
      drawCards(ctx, playerId, 1, true);
    },
  });

  // CHAR_003 Sơn Tinh
  registerCardEffect('CHAR_003', {
    canActivate: (state, { playerId, source }) => checkOPT(state, playerId, source),
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      markOPT(ctx.state, playerId, source);
      addModifier(ctx, source.instanceId, {
        sourceInstanceId: source.instanceId,
        atkDelta: 500,
        defDelta: 500,
        expiresAt: 'PERMANENT',
      });
      const oppFaceUpSpells = getOpponentSpellsTraps(ctx.state, playerId).filter(
        (c) => isCardFaceUp(c) && getCardDef(c.cardId)?.category === 'SPELL',
      );
      const t = pickTarget(ctx.state, targetInstanceIds, oppFaceUpSpells);
      if (t) negateEffect(ctx, t.instanceId);
    },
    onDamageCalc: (_ctx, attacker, defender, ref) => {
      if (attacker.cardId === 'CHAR_003' && defender?.cardId === 'CHAR_075') {
        ref.attackerBonus += 1000;
      } else if (defender?.cardId === 'CHAR_003' && attacker.cardId === 'CHAR_075') {
        ref.defenderBonus += 1000;
      }
    },
  });

  // CHAR_004 Thánh Gióng
  registerCardEffect('CHAR_004', {
    canSpecialSummonFromHand: (state, card) => {
      const p = state.players[card.controllerId];
      if (!p) return false;
      if (p.lp <= 4000) return true;
      return getOwnMonsters(state, card.controllerId).some((m) => m.cardId === 'CHAR_067');
    },
    onDestroyEnemy: (ctx, attacker) => {
      if (!attacker.counters.extraAttackUsedThisTurn) {
        attacker.attacksRemaining += 1;
        attacker.counters.extraAttackUsedThisTurn = 1;
        appendLog(ctx.state, 'Thánh Gióng thừa thắng xông lên — được đánh thêm 1 lần!');
      }
    },
  });

  // CHAR_005 Chử Đồng Tử
  registerCardEffect('CHAR_005', {
    onStandby: (ctx, card) => {
      if (hasFaceUpCardId(ctx.state, card.controllerId, 'CHAR_006')) {
        drawCards(ctx, card.controllerId, 1, true);
      }
    },
  });

  // CHAR_006 Tiên Dung Công Chúa
  registerCardEffect('CHAR_006', {
    onSummon: (ctx, card) => {
      searchDeck(
        ctx,
        card.controllerId,
        (c) => c.cardId === 'CHAR_005' || c.cardId === 'FIELD_003',
        'HAND',
      );
    },
  });

  // CHAR_007 Mẫu Liễu Hạnh (QUICK_EFFECT)
  registerCardEffect('CHAR_007', {
    canUseTrapOrQuick: () => true,
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      if (getOpponentMonsters(state, playerId).length === 0) return 'Đối thủ không có Nhân vật trên sân.';
      return null;
    },
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      markOPT(ctx.state, playerId, source);
      const t = pickTarget(ctx.state, targetInstanceIds, getOpponentMonsters(ctx.state, playerId));
      if (t) {
        changePosition(ctx, t.instanceId, 'FACE_UP_DEF');
        negateEffect(ctx, t.instanceId, ctx.state.turnNumber);
      }
      const p = ctx.state.players[playerId];
      const hasSpellInGY = p?.graveyard.some((id) => getCardDef(ctx.state.cards[id]?.cardId ?? '')?.category === 'SPELL');
      if (hasSpellInGY) {
        drawCards(ctx, playerId, 1, true);
      }
    },
  });

  // CHAR_008 Thần Kim Quy
  registerCardEffect('CHAR_008', {
    onSummon: (ctx, card) => {
      searchDeck(
        ctx,
        card.controllerId,
        (c) => c.cardId === 'EQUIP_001' || c.cardId === 'EQUIP_002',
        'HAND',
      );
    },
  });

  // CHAR_009 Ngọc Hoàng Thượng Đế
  registerCardEffect('CHAR_009', {
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      const p = state.players[playerId];
      if (!p || p.lp <= 1000) return 'Không đủ LP (cần > 1000 LP).';
      if (getOpponentMonsters(state, playerId).length + getOpponentSpellsTraps(state, playerId).length === 0) {
        return 'Không có bài trên sân đối thủ.';
      }
      return null;
    },
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      markOPT(ctx.state, playerId, source);
      inflictDamage(ctx, playerId, 1000, 'Ngọc Hoàng Thượng Đế');
      const candidates = [...getOpponentMonsters(ctx.state, playerId), ...getOpponentSpellsTraps(ctx.state, playerId)];
      const t = pickTarget(ctx.state, targetInstanceIds, candidates);
      if (t) banishCard(ctx, t.instanceId);
    },
  });

  // CHAR_010 Thiên Lôi
  registerCardEffect('CHAR_010', {
    onSummon: (ctx, card) => {
      const targets = getOpponentMonsters(ctx.state, card.controllerId, true).filter((m) => {
        const st = computeEffectiveStats(ctx.state, m.instanceId);
        return st.alignment === 'AC' && st.atk <= 2000;
      });
      let destroyed = 0;
      for (const t of targets) {
        if (destroyCard(ctx, t.instanceId, 'EFFECT', card.controllerId)) {
          destroyed++;
        }
      }
      if (destroyed > 0) {
        inflictDamage(ctx, getOpponentId(ctx.state, card.controllerId), destroyed * 400, 'Thiên Lôi giáng thế', card.controllerId);
      }
    },
  });

  // CHAR_011 Nam Tào
  registerCardEffect('CHAR_011', {
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      const p = state.players[playerId];
      if (!p) return 'Không hợp lệ.';
      const hasBacDau = hasFaceUpCardId(state, playerId, 'CHAR_012');
      const maxLv = hasBacDau ? 7 : 4;
      const hasTarget = p.graveyard.some((id) => {
        const c = state.cards[id];
        const d = c ? getCardDef(c.cardId) : undefined;
        return d && d.category === 'CHARACTER' && d.alignment === 'THIEN' && (d.level ?? 0) <= maxLv;
      });
      if (!hasTarget) return 'Không có bài THIEN phù hợp dưới Âm Phủ.';
      if (getEmptyMonsterSlot(state, playerId) === null) return 'Sân Nhân vật đã đầy.';
      return null;
    },
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      markOPT(ctx.state, playerId, source);
      const p = ctx.state.players[playerId]!;
      const hasBacDau = hasFaceUpCardId(ctx.state, playerId, 'CHAR_012');
      const maxLv = hasBacDau ? 7 : 4;
      const candidates = p.graveyard
        .map((id) => ctx.state.cards[id])
        .filter((c): c is CardInstance => {
          if (!c) return false;
          const d = getCardDef(c.cardId);
          return Boolean(d && d.category === 'CHARACTER' && d.alignment === 'THIEN' && (d.level ?? 0) <= maxLv);
        });
      const t = pickTarget(ctx.state, targetInstanceIds, candidates);
      if (t && specialSummon(ctx, playerId, t.instanceId, 'FACE_UP_ATK')) {
        if (!hasBacDau) {
          const baseAtk = getCardDef(t.cardId)?.baseAtk ?? 0;
          addModifier(ctx, t.instanceId, {
            sourceInstanceId: source.instanceId,
            atkDelta: -Math.floor(baseAtk / 2),
            defDelta: 0,
            expiresAt: 'PERMANENT',
          });
        }
      }
    },
  });

  // CHAR_012 Bắc Đẩu
  registerCardEffect('CHAR_012', {
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      if (getOpponentMonsters(state, playerId, true).length === 0) return 'Đối thủ không có Nhân vật ngửa.';
      return null;
    },
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      markOPT(ctx.state, playerId, source);
      const t = pickTarget(ctx.state, targetInstanceIds, getOpponentMonsters(ctx.state, playerId, true));
      if (t) {
        addCounter(ctx.state ? ctx : ctx, t.instanceId, 'soTu', 1);
        scheduleDelayedEffect(ctx.state, {
          triggerPhase: 'END',
          triggerTurn: ctx.state.turnNumber + 1,
          ownerId: playerId,
          sourceInstanceId: source.instanceId,
          cardId: 'CHAR_012',
          effectKey: 'SO_TU_DESTROY',
          targetInstanceId: t.instanceId,
        });
      }
    },
  });

  // CHAR_013 Hùng Vương Thứ Nhất
  registerCardEffect('CHAR_013', {
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      const p = state.players[playerId];
      const hasLv4 = p?.hand.some((id) => {
        const d = getCardDef(state.cards[id]?.cardId ?? '');
        return d && d.category === 'CHARACTER' && (d.level ?? 99) <= 4;
      });
      if (!hasLv4) return 'Không có Nhân vật <= 4 sao trên tay.';
      if (getEmptyMonsterSlot(state, playerId) === null) return 'Sân Nhân vật đã đầy.';
      return null;
    },
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      markOPT(ctx.state, playerId, source);
      const p = ctx.state.players[playerId]!;
      const candidates = p.hand
        .map((id) => ctx.state.cards[id])
        .filter((c): c is CardInstance => {
          if (!c) return false;
          const d = getCardDef(c.cardId);
          return Boolean(d && d.category === 'CHARACTER' && (d.level ?? 99) <= 4);
        });
      const t = pickTarget(ctx.state, targetInstanceIds, candidates);
      if (t) specialSummon(ctx, playerId, t.instanceId, 'FACE_UP_ATK');
    },
  });

  // CHAR_014 An Dương Vương
  registerCardEffect('CHAR_014', {
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      const hasNoThan = source.attachedInstanceIds.some((id) => state.cards[id]?.cardId === 'EQUIP_001');
      if (!hasNoThan) return 'Cần gắn Nỏ Thần An Dương Vương.';
      if (getOpponentMonsters(state, playerId).length + getOpponentSpellsTraps(state, playerId).length === 0) {
        return 'Không có bài địch trên sân.';
      }
      return null;
    },
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      markOPT(ctx.state, playerId, source);
      const candidates = [...getOpponentMonsters(ctx.state, playerId), ...getOpponentSpellsTraps(ctx.state, playerId)];
      const t = pickTarget(ctx.state, targetInstanceIds, candidates);
      if (t) destroyCard(ctx, t.instanceId, 'EFFECT', playerId);
    },
  });

  // CHAR_015 Trưng Trắc
  registerCardEffect('CHAR_015', {
    onAttackDeclare: (ctx, _attacker, target) => {
      if (target) negateEffect(ctx, target.instanceId, ctx.state.turnNumber);
    },
  });

  // CHAR_016 Trưng Nhị
  registerCardEffect('CHAR_016', {
    canSpecialSummonFromHand: (state, card) => hasFaceUpCardId(state, card.controllerId, 'CHAR_015'),
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      const setST = getOpponentSpellsTraps(state, playerId).filter((c) => c.position === 'FACE_DOWN');
      if (setST.length === 0) return 'Đối thủ không có Phép/Bẫy úp.';
      return null;
    },
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      markOPT(ctx.state, playerId, source);
      const setST = getOpponentSpellsTraps(ctx.state, playerId).filter((c) => c.position === 'FACE_DOWN');
      const t = pickTarget(ctx.state, targetInstanceIds, setST);
      if (t) destroyCard(ctx, t.instanceId, 'EFFECT', playerId);
    },
  });

  // CHAR_017 Bà Triệu
  registerCardEffect('CHAR_017', {
    onDamageCalc: (ctx, attacker, defender, ref) => {
      if (attacker.cardId === 'CHAR_017' && defender) {
        const aStat = computeEffectiveStats(ctx.state, attacker.instanceId);
        const dStat = computeEffectiveStats(ctx.state, defender.instanceId);
        if (dStat.atk > aStat.atk) {
          ref.attackerBonus += 800;
        }
      }
    },
  });

  // CHAR_018 Lý Nam Đế
  registerCardEffect('CHAR_018', {
    onSummon: (ctx, card) => {
      const oppId = getOpponentId(ctx.state, card.controllerId);
      const opp = ctx.state.players[oppId];
      if (!opp) return;
      const matchCard = opp.hand.find((id) => getCardDef(ctx.state.cards[id]?.cardId ?? '')?.category === 'CHARACTER');
      if (matchCard) {
        sendToGraveyard(ctx, matchCard);
      } else {
        inflictDamage(ctx, oppId, 500, 'Lý Nam Đế', card.controllerId);
      }
    },
  });

  // CHAR_019 Triệu Quang Phục (Aura handled in auras.ts, half direct damage handled in combat.ts)
  registerCardEffect('CHAR_019', {});

  // CHAR_020 Ngô Quyền
  registerCardEffect('CHAR_020', {
    onSummon: (ctx, card) => {
      searchDeck(ctx, card.controllerId, (c) => c.cardId === 'TRAP_001', 'SPELL_SET');
    },
  });

  // CHAR_021 Đinh Bộ Lĩnh
  registerCardEffect('CHAR_021', {
    onDestroyEnemy: (ctx, attacker) => {
      drawCards(ctx, attacker.controllerId, 1, true);
    },
  });

  // CHAR_022 Lê Hoàn
  registerCardEffect('CHAR_022', {
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      if (getOwnMonsters(state, playerId).length < 1) return 'Cần 1 Nhân vật để hiến tế.';
      if (getOpponentSpellsTraps(state, playerId).length === 0) return 'Đối thủ không có Phép/Bẫy.';
      return null;
    },
    onActivate: (ctx, { playerId, source, tributeInstanceIds, targetInstanceIds }) => {
      markOPT(ctx.state, playerId, source);
      const trib = pickTarget(ctx.state, tributeInstanceIds, getOwnMonsters(ctx.state, playerId));
      if (!trib) return;
      sendToGraveyard(ctx, trib.instanceId);
      const oppST = getOpponentSpellsTraps(ctx.state, playerId);
      const chosen = (targetInstanceIds?.length ? oppST.filter((c) => targetInstanceIds.includes(c.instanceId)) : oppST).slice(0, 2);
      for (const c of chosen) {
        destroyCard(ctx, c.instanceId, 'EFFECT', playerId);
      }
      inflictDamage(ctx, getOpponentId(ctx.state, playerId), 600, 'Lê Hoàn', playerId);
    },
  });

  // CHAR_023 Lý Thường Kiệt
  registerCardEffect('CHAR_023', {
    canSpecialSummonFromHand: (state, card) => {
      const oppMonsters = getOpponentMonsters(state, card.controllerId);
      return oppMonsters.length >= 2;
    },
    canUseTrapOrQuick: (state) => state.chain.some((l) => getCardDef(l.cardId)?.category === 'CHARACTER'),
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      const hasCharLink = state.chain.some((l) => l.playerId !== playerId && getCardDef(l.cardId)?.category === 'CHARACTER');
      if (!hasCharLink) return 'Chỉ kích hoạt để vô hiệu hóa hiệu ứng Nhân vật địch đang trong chuỗi.';
      return null;
    },
    onActivate: (ctx, { playerId, source }) => {
      markOPT(ctx.state, playerId, source);
      for (let i = ctx.state.chain.length - 1; i >= 0; i--) {
        const l = ctx.state.chain[i];
        if (l && l.playerId !== playerId && getCardDef(l.cardId)?.category === 'CHARACTER') {
          l.negated = true;
          break;
        }
      }
    },
  });

  // CHAR_024 Trần Hưng Đạo
  registerCardEffect('CHAR_024', {
    onBeingAttacked: (ctx, defender, attacker) => {
      if (!checkOPT(ctx.state, defender.controllerId, defender, 'COUNTER_ATK') && ctx.state.battleContext) {
        markOPT(ctx.state, defender.controllerId, defender, 'COUNTER_ATK');
        ctx.state.battleContext.attackNegated = true;
        inflictDamage(ctx, attacker.controllerId, 1000, 'Trần Hưng Đạo phản kích', defender.controllerId);
        return true;
      }
      return false;
    },
  });

  // CHAR_025 Phạm Ngũ Lão
  registerCardEffect('CHAR_025', {
    onSummon: (ctx, card) => {
      if (hasFaceUpCardId(ctx.state, card.controllerId, 'CHAR_024')) {
        const oppCount = getOpponentMonsters(ctx.state, card.controllerId).length;
        if (oppCount > 1 && card.position === 'FACE_UP_ATK') {
          card.attacksRemaining = oppCount;
        }
      }
    },
    onAttackDeclare: (ctx, attacker) => {
      if (
        hasFaceUpCardId(ctx.state, attacker.controllerId, 'CHAR_024') &&
        !attacker.counters.phamNguLaoMultiAtk &&
        getOpponentMonsters(ctx.state, attacker.controllerId).length > 1
      ) {
        attacker.counters.phamNguLaoMultiAtk = 1;
        attacker.attacksRemaining += getOpponentMonsters(ctx.state, attacker.controllerId).length - 1;
      }
    },
  });

  // CHAR_026 Trần Quốc Toản
  registerCardEffect('CHAR_026', {
    onDestroyed: (ctx, card) => {
      const found = searchDeck(
        ctx,
        card.ownerId,
        (c) => getCardDef(c.cardId)?.tags.includes('DANH_TUONG') ?? false,
        'HAND',
      );
      if (found) {
        const lv = getCardDef(found.cardId)?.level ?? 99;
        if (lv <= 6 && getEmptyMonsterSlot(ctx.state, card.ownerId) !== null) {
          specialSummon(ctx, card.ownerId, found.instanceId, 'FACE_UP_ATK');
        }
      }
    },
  });

  // CHAR_027 Yết Kiêu
  registerCardEffect('CHAR_027', {
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      const valid = getOpponentMonsters(state, playerId, true).filter((m) => {
        const st = computeEffectiveStats(state, m.instanceId);
        return st.element === 'THUY' || st.atk >= 2000;
      });
      if (valid.length === 0) return 'Không có bài địch hệ Thủy hoặc ATK >= 2000.';
      return null;
    },
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      markOPT(ctx.state, playerId, source);
      const valid = getOpponentMonsters(ctx.state, playerId, true).filter((m) => {
        const st = computeEffectiveStats(ctx.state, m.instanceId);
        return st.element === 'THUY' || st.atk >= 2000;
      });
      const t = pickTarget(ctx.state, targetInstanceIds, valid);
      if (t) {
        addModifier(ctx, t.instanceId, {
          sourceInstanceId: source.instanceId,
          atkDelta: -800,
          defDelta: 0,
          expiresAt: 'END_OF_TURN',
        });
        negateEffect(ctx, t.instanceId, ctx.state.turnNumber);
      }
    },
  });

  // CHAR_028 Dã Tượng
  registerCardEffect('CHAR_028', {
    canUseTrapOrQuick: (state, card, playerId) =>
      Boolean(
        state.battleContext &&
          state.battleContext.targetInstanceId &&
          state.battleContext.targetInstanceId !== card.instanceId &&
          state.cards[state.battleContext.targetInstanceId]?.controllerId === playerId,
      ),
    canActivate: (state, { playerId, source }) => {
      if (
        !state.battleContext ||
        !state.battleContext.targetInstanceId ||
        state.battleContext.targetInstanceId === source.instanceId ||
        state.cards[state.battleContext.targetInstanceId]?.controllerId !== playerId
      ) {
        return 'Chỉ kích hoạt khi đồng minh khác bị tấn công.';
      }
      return null;
    },
    onActivate: (ctx, { source }) => {
      if (ctx.state.battleContext) {
        ctx.state.battleContext.redirectedTargetId = source.instanceId;
        addModifier(ctx, source.instanceId, {
          sourceInstanceId: source.instanceId,
          atkDelta: 0,
          defDelta: 400,
          expiresAt: 'END_OF_TURN',
        });
      }
    },
  });

  // CHAR_029 Lê Lợi (Aura & banish on battle kill handled in auras.ts & primitives.ts)
  registerCardEffect('CHAR_029', {});

  // CHAR_030 Quang Trung
  registerCardEffect('CHAR_030', {
    onSummon: (ctx, card) => {
      ctx.state.trapsDisabledThisBattlePhase = true;
      appendLog(ctx.state, 'Quang Trung xuất trận — toàn quân +600 ATK và phong tỏa Bẫy địch trong lượt này!');
    },
  });

  // CHAR_031 Nguyễn Trãi
  registerCardEffect('CHAR_031', {
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      const valid = getOpponentMonsters(state, playerId, true).filter((m) => {
        const st = computeEffectiveStats(state, m.instanceId);
        return (st.alignment === 'AC' || st.alignment === 'TRUNG_LAP') && st.atk <= 2000;
      });
      if (valid.length === 0) return 'Không có bài AC/TRUNG_LAP địch có ATK <= 2000.';
      if (getEmptyMonsterSlot(state, playerId) === null) return 'Sân mình đã đầy.';
      return null;
    },
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      markOPT(ctx.state, playerId, source);
      const valid = getOpponentMonsters(ctx.state, playerId, true).filter((m) => {
        const st = computeEffectiveStats(ctx.state, m.instanceId);
        return (st.alignment === 'AC' || st.alignment === 'TRUNG_LAP') && st.atk <= 2000;
      });
      const t = pickTarget(ctx.state, targetInstanceIds, valid);
      if (t) {
        t.alignmentOverride = 'THIEN';
        stealControl(ctx, t.instanceId, playerId, true);
      }
    },
  });

  // CHAR_032 Nguyễn Bỉnh Khiêm
  registerCardEffect('CHAR_032', {
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      if ((state.players[playerId]?.deck.length ?? 0) === 0) return 'Deck đã hết bài.';
      return null;
    },
    onActivate: (ctx, { playerId, source }) => {
      markOPT(ctx.state, playerId, source);
      const p = ctx.state.players[playerId];
      if (!p) return;
      const top3 = p.deck.splice(0, 3);
      const picked = top3.shift();
      if (picked) {
        const c = ctx.state.cards[picked];
        if (c) {
          c.zone = 'HAND';
          c.position = 'FACE_UP';
        }
        p.hand.push(picked);
      }
      for (const rest of top3) {
        p.deck.push(rest);
      }
      appendLog(ctx.state, `${p.displayName} tiên tri 3 lá đầu Deck: lấy 1 lên tay, 2 lá xuống đáy Deck.`, playerId);
    },
  });

  // CHAR_033 Trạng Quỳnh
  registerCardEffect('CHAR_033', {
    onBeingAttacked: (ctx, defender, attacker) => {
      if (checkOPT(ctx.state, defender.controllerId, defender, 'TRICK')) return false;
      markOPT(ctx.state, defender.controllerId, defender, 'TRICK');
      const oppMonsters = getOwnMonsters(ctx.state, attacker.controllerId).filter((m) => m.instanceId !== attacker.instanceId);
      if (oppMonsters.length > 0 && ctx.state.battleContext) {
        ctx.state.battleContext.redirectedTargetId = oppMonsters[0]!.instanceId;
        appendLog(ctx.state, 'Trạng Quỳnh lừa đòn đánh sang chính quân địch!');
      } else if (ctx.state.battleContext) {
        ctx.state.battleContext.attackNegated = true;
        appendLog(ctx.state, 'Trạng Quỳnh dùng mưu hủy bỏ đòn tấn công!');
      }
      return true;
    },
  });

  // CHAR_034 Trạng Lường
  registerCardEffect('CHAR_034', {
    onSummon: (ctx, card) => {
      const drawn = drawCards(ctx, card.controllerId, 1, true);
      if (drawn[0]) {
        const d = getCardDef(ctx.state.cards[drawn[0]]?.cardId ?? '');
        if (d?.category === 'SPELL') {
          drawCards(ctx, card.controllerId, 1, true);
        }
      }
    },
  });

  // CHAR_035 Chu Văn An
  registerCardEffect('CHAR_035', {
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      if ((state.players[playerId]?.hand.length ?? 0) === 0) return 'Cần 1 lá trên tay để bỏ.';
      const acTargets = getOpponentMonsters(state, playerId, true).filter((m) => getEffectiveAlignment(m) === 'AC');
      if (acTargets.length === 0) return 'Không có Nhân vật AC trên sân địch.';
      return null;
    },
    onActivate: (ctx, { playerId, source, discardInstanceIds, targetInstanceIds }) => {
      markOPT(ctx.state, playerId, source);
      const p = ctx.state.players[playerId]!;
      const discId = discardInstanceIds?.[0] ?? p.hand[0];
      if (discId) sendToGraveyard(ctx, discId);
      const acTargets = getOpponentMonsters(ctx.state, playerId, true).filter((m) => getEffectiveAlignment(m) === 'AC');
      const t = pickTarget(ctx.state, targetInstanceIds, acTargets);
      if (t) {
        negateEffect(ctx, t.instanceId);
        destroyCard(ctx, t.instanceId, 'EFFECT', playerId);
      }
    },
  });

  // CHAR_036 Hải Thượng Lãn Ông
  registerCardEffect('CHAR_036', {
    onEndPhase: (ctx, card) => {
      healLP(ctx, card.controllerId, 1000, 'Hải Thượng Lãn Ông');
    },
    canActivate: (state, { playerId }) => {
      const p = state.players[playerId];
      const hasGY = p?.graveyard.some((id) => getCardDef(state.cards[id]?.cardId ?? '')?.category === 'CHARACTER');
      if (!hasGY) return 'Không có Nhân vật dưới Âm Phủ.';
      return null;
    },
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      sendToGraveyard(ctx, source.instanceId);
      const p = ctx.state.players[playerId]!;
      const candidates = p.graveyard
        .map((id) => ctx.state.cards[id])
        .filter((c): c is CardInstance => Boolean(c && getCardDef(c.cardId)?.category === 'CHARACTER'));
      const t = pickTarget(ctx.state, targetInstanceIds, candidates);
      if (t) specialSummon(ctx, playerId, t.instanceId, 'FACE_UP_ATK');
    },
  });

  // CHAR_037 Cao Lỗ
  registerCardEffect('CHAR_037', {
    onSendToGY: (ctx, card) => {
      searchDeck(
        ctx,
        card.ownerId,
        (c) => c.cardId === 'EQUIP_001' || getCardDef(c.cardId)?.subType === 'EQUIP',
        'HAND',
      );
    },
  });

  // CHAR_038 Thiền Sư Từ Đạo Hạnh
  registerCardEffect('CHAR_038', {
    onDestroyed: (ctx, card) => {
      scheduleDelayedEffect(ctx.state, {
        triggerPhase: 'STANDBY',
        triggerTurn: ctx.state.turnNumber + 1,
        ownerId: card.ownerId,
        sourceInstanceId: card.instanceId,
        cardId: 'CHAR_038',
        effectKey: 'TU_DAO_HANH_REBORN',
      });
    },
    onDelayedEffect: (ctx, key, payload) => {
      if (key === 'TU_DAO_HANH_REBORN' && typeof payload.ownerId === 'string') {
        const found = searchDeck(
          ctx,
          payload.ownerId,
          (c) => {
            const d = getCardDef(c.cardId);
            return Boolean(d && d.category === 'CHARACTER' && (d.level ?? 99) <= 5);
          },
          'FIELD_ATK',
        );
        if (found) negateEffect(ctx, found.instanceId);
      }
    },
  });

  // CHAR_039 Nguyễn Minh Không
  registerCardEffect('CHAR_039', {
    canActivate: (state, { playerId, source }) => checkOPT(state, playerId, source),
    onActivate: (ctx, { playerId, source }) => {
      markOPT(ctx.state, playerId, source);
      for (const pid of ctx.state.playerOrder) {
        const p = ctx.state.players[pid];
        if (!p) continue;
        for (const mId of p.monsterZones) {
          if (!mId) continue;
          const m = ctx.state.cards[mId];
          if (m && isCardFaceUp(m) && getEffectiveAlignment(m) === 'AC') {
            negateEffect(ctx, m.instanceId, ctx.state.turnNumber);
          }
        }
      }
    },
  });

  // CHAR_040 Bùi Thị Xuân (Aura & ON_FLIP block handled in auras.ts and combat.ts)
  registerCardEffect('CHAR_040', {});

  // CHAR_041 Công Chúa Huyền Trân
  registerCardEffect('CHAR_041', {
    onSummon: (ctx, card) => {
      drawCards(ctx, card.controllerId, 1, true);
      const oppId = getOpponentId(ctx.state, card.controllerId);
      drawCards(ctx, oppId, 1, true);
      const emptySlot = getEmptyMonsterSlot(ctx.state, oppId);
      if (emptySlot !== null) {
        lockMonsterSlot(ctx, oppId, emptySlot, 2);
      }
    },
  });

  // CHAR_042 Hồ Xuân Hương
  registerCardEffect('CHAR_042', {
    canActivate: (state, { playerId, source }) => checkOPT(state, playerId, source),
    onActivate: (ctx, { playerId, source }) => {
      markOPT(ctx.state, playerId, source);
      const acOpp = getOpponentMonsters(ctx.state, playerId, true).filter((m) => getEffectiveAlignment(m) === 'AC');
      for (const m of acOpp) {
        addModifier(ctx, m.instanceId, {
          sourceInstanceId: source.instanceId,
          atkDelta: -600,
          defDelta: -600,
          expiresAt: 'PERMANENT',
        });
      }
    },
  });

  // CHAR_043 Thạch Sanh
  registerCardEffect('CHAR_043', {
    onDamageCalc: (_ctx, attacker, defender, ref) => {
      if (attacker.cardId === 'CHAR_043' && defender && getCardDef(defender.cardId)?.tags.includes('YEU_MA')) {
        ref.attackerBonus += 800;
      } else if (defender?.cardId === 'CHAR_043' && getCardDef(attacker.cardId)?.tags.includes('YEU_MA')) {
        ref.defenderBonus += 800;
      }
    },
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      const hasDan = source.attachedInstanceIds.some((id) => state.cards[id]?.cardId === 'EQUIP_004');
      if (!hasDan) return 'Cần gắn Đàn Thần Thạch Sanh.';
      if (getOpponentMonsters(state, playerId).length === 0) return 'Không có bài địch.';
      return null;
    },
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      markOPT(ctx.state, playerId, source);
      const t = pickTarget(ctx.state, targetInstanceIds, getOpponentMonsters(ctx.state, playerId));
      if (t) t.cannotAttackTurns = Math.max(t.cannotAttackTurns, 1);
    },
  });

  // CHAR_044 Cô Tấm
  registerCardEffect('CHAR_044', {
    onDestroyed: (ctx, card) => {
      // Check if opponent has Cám + Mẹ Cám negating Cô Tấm rebirth
      const oppId = getOpponentId(ctx.state, card.ownerId);
      if (hasFaceUpCardId(ctx.state, oppId, 'CHAR_093') && hasFaceUpCardId(ctx.state, oppId, 'CHAR_092')) {
        appendLog(ctx.state, 'Mẹ con Cám chặn đứng tái sinh của Cô Tấm!');
        return;
      }
      const rebirths = card.counters.tamRebirth ?? 0;
      if (rebirths >= 3) return;
      scheduleDelayedEffect(ctx.state, {
        triggerPhase: 'END',
        triggerTurn: ctx.state.turnNumber,
        ownerId: card.ownerId,
        sourceInstanceId: card.instanceId,
        cardId: 'CHAR_044',
        effectKey: 'CO_TAM_REBIRTH',
        targetInstanceId: card.instanceId,
        meta: { rebirthCount: rebirths + 1 },
      });
    },
    onDelayedEffect: (ctx, key, payload) => {
      if (key === 'CO_TAM_REBIRTH' && typeof payload.targetInstanceId === 'string') {
        const c = ctx.state.cards[payload.targetInstanceId];
        if (c && c.zone === 'GRAVEYARD') {
          if (specialSummon(ctx, c.ownerId, c.instanceId, 'FACE_UP_ATK')) {
            const count = Number(payload.rebirthCount ?? 1);
            c.counters.tamRebirth = count;
            addModifier(ctx, c.instanceId, {
              sourceInstanceId: c.instanceId,
              atkDelta: count * 500,
              defDelta: 0,
              expiresAt: 'PERMANENT',
            });
          }
        }
      }
    },
  });

  // CHAR_045 Sọ Dừa
  registerCardEffect('CHAR_045', {
    canActivate: (state, { source }) => {
      if (source.counters.soDuaTransformed) return 'Đã hóa thân trong trận này.';
      if (source.turnPlacedOnField >= state.turnNumber) return 'Cần tồn tại qua ít nhất 1 lượt.';
      return null;
    },
    onActivate: (ctx, { source }) => {
      source.counters.soDuaTransformed = 1;
      source.position = 'FACE_UP_ATK';
      source.attacksRemaining = Math.max(source.attacksRemaining, 1);
      addModifier(ctx, source.instanceId, {
        sourceInstanceId: source.instanceId,
        atkDelta: 1600,
        defDelta: 0,
        expiresAt: 'PERMANENT',
      });
    },
  });

  // CHAR_046 Mai An Tiêm
  registerCardEffect('CHAR_046', {
    onStandby: (ctx, card) => {
      addCounter(ctx, card.instanceId, 'duaHau', 1);
    },
    canActivate: (_state, { source }) => {
      if ((source.counters.duaHau ?? 0) < 2) return 'Cần ít nhất 2 ấn Dưa Hấu.';
      return null;
    },
    onActivate: (ctx, { playerId, source }) => {
      addCounter(ctx, source.instanceId, 'duaHau', -2);
      drawCards(ctx, playerId, 2, true);
      healLP(ctx, playerId, 500, 'Mai An Tiêm');
    },
  });

  // CHAR_047 Lang Liêu
  registerCardEffect('CHAR_047', {
    onSummon: (ctx, card) => {
      const allies = getOwnMonsters(ctx.state, card.controllerId).filter((m) => isCardFaceUp(m));
      const t1 = allies[0] ?? card;
      const t2 = allies[1] ?? t1;
      addModifier(ctx, t1.instanceId, {
        sourceInstanceId: card.instanceId,
        atkDelta: 0,
        defDelta: 500,
        expiresAt: 'PERMANENT',
      });
      addModifier(ctx, t2.instanceId, {
        sourceInstanceId: card.instanceId,
        atkDelta: 500,
        defDelta: 0,
        expiresAt: 'PERMANENT',
      });
    },
  });

  // CHAR_048 Chú Cuội
  registerCardEffect('CHAR_048', {
    onBeingAttacked: (ctx, defender, attacker) => {
      if (checkOPT(ctx.state, defender.controllerId, defender, 'CUOI')) return false;
      markOPT(ctx.state, defender.controllerId, defender, 'CUOI');
      if (ctx.state.battleContext) {
        ctx.state.battleContext.attackNegated = true;
        changePosition(ctx, attacker.instanceId, 'FACE_UP_DEF');
        return true;
      }
      return false;
    },
  });

  // CHAR_049 Chị Hằng
  registerCardEffect('CHAR_049', {
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      if (getOpponentMonsters(state, playerId).length + getOpponentSpellsTraps(state, playerId).length === 0) {
        return 'Không có lá bài địch trên sân.';
      }
      return null;
    },
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      markOPT(ctx.state, playerId, source);
      const candidates = [...getOpponentMonsters(ctx.state, playerId), ...getOpponentSpellsTraps(ctx.state, playerId)];
      const t = pickTarget(ctx.state, targetInstanceIds, candidates);
      if (t) bounceToHand(ctx, t.instanceId);
    },
  });

  // CHAR_050 Thằng Bờm
  registerCardEffect('CHAR_050', {
    onBeingAttacked: (ctx, defender, attacker) => {
      const oppId = attacker.controllerId;
      const opp = ctx.state.players[oppId];
      if (!opp) return false;
      if (opp.hand.length > 0) {
        discardRandomCards(ctx, oppId, 1);
        return false;
      }
      if (ctx.state.battleContext) {
        ctx.state.battleContext.attackNegated = true;
        drawCards(ctx, defender.controllerId, 1, true);
        return true;
      }
      return false;
    },
  });

  // CHAR_051 Ông Bụt (HAND_TRAP)
  registerCardEffect('CHAR_051', {
    canActivate: (state, { playerId }) => {
      const hasThien = getOwnMonsters(state, playerId).some(
        (m) => isCardFaceUp(m) && getEffectiveAlignment(m) === 'THIEN',
      );
      if (!hasThien) return 'Cần có Nhân vật THIEN trên sân để bảo hộ.';
      return null;
    },
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      sendToGraveyard(ctx, source.instanceId);
      const thienMons = getOwnMonsters(ctx.state, playerId).filter(
        (m) => isCardFaceUp(m) && getEffectiveAlignment(m) === 'THIEN',
      );
      const t = pickTarget(ctx.state, targetInstanceIds, thienMons);
      if (t) {
        addModifier(ctx, t.instanceId, {
          sourceInstanceId: source.instanceId,
          atkDelta: 600,
          defDelta: 0,
          expiresAt: 'PERMANENT',
        });
        t.battleDestroyImmuneUsedThisTurn = false;
        if (ctx.state.battleContext && ctx.state.battleContext.targetInstanceId === t.instanceId) {
          ctx.state.battleContext.attackNegated = true;
        }
      }
    },
  });

  // CHAR_052 Anh Khoai
  registerCardEffect('CHAR_052', {
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      if (getOpponentMonsters(state, playerId).length === 0) return 'Không có Nhân vật địch.';
      return null;
    },
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      markOPT(ctx.state, playerId, source);
      const t = pickTarget(ctx.state, targetInstanceIds, getOpponentMonsters(ctx.state, playerId));
      if (t) {
        t.cannotAttackTurns = Math.max(t.cannotAttackTurns, 1);
        t.cannotBeTributed = true;
      }
    },
  });

  // CHAR_053 Người Em (Cây Khế)
  registerCardEffect('CHAR_053', {
    onSummon: (ctx, card) => {
      searchDeck(ctx, card.controllerId, (c) => c.cardId === 'CHAR_071', 'HAND');
    },
  });

  // CHAR_054 Chàng Trương Chi
  registerCardEffect('CHAR_054', {
    onSendToGY: (ctx, card) => {
      const oppMonsters = getOpponentMonsters(ctx.state, card.ownerId, true);
      for (const m of oppMonsters) {
        addModifier(ctx, m.instanceId, {
          sourceInstanceId: card.instanceId,
          atkDelta: -700,
          defDelta: 0,
          expiresAt: 'PERMANENT',
        });
      }
    },
  });

  // CHAR_055 Mỵ Châu
  registerCardEffect('CHAR_055', {
    onLeaveField: (ctx, card) => {
      const found = searchDeck(
        ctx,
        card.ownerId,
        (c) => {
          const d = getCardDef(c.cardId);
          return Boolean(d && d.tags.includes('ANH_HUNG') && (d.level ?? 99) <= 6);
        },
        'FIELD_ATK',
      );
      if (found) {
        discardRandomCards(ctx, card.ownerId, 1);
      }
    },
  });

  // CHAR_056 Trọng Thủy
  registerCardEffect('CHAR_056', {
    onSummon: (ctx, card) => {
      const oppEquips = getOpponentSpellsTraps(ctx.state, card.controllerId).filter(
        (c) => getCardDef(c.cardId)?.subType === 'EQUIP',
      );
      if (oppEquips[0]) {
        destroyCard(ctx, oppEquips[0].instanceId, 'EFFECT', card.controllerId);
        inflictDamage(ctx, getOpponentId(ctx.state, card.controllerId), 800, 'Trọng Thủy', card.controllerId);
      }
    },
  });

  // CHAR_057 Lục Vân Tiên
  registerCardEffect('CHAR_057', {
    canSpecialSummonFromHand: (state) =>
      Object.values(state.cards).some(
        (c) => c.zone === 'MONSTER_ZONE' && isCardFaceUp(c) && getEffectiveAlignment(c) === 'AC',
      ),
  });

  // CHAR_058 Kiều Nguyệt Nga (Aura handled in auras.ts, first battle protection in combat.ts)
  registerCardEffect('CHAR_058', {});

  // CHAR_059 Thúy Kiều (QUICK_EFFECT)
  registerCardEffect('CHAR_059', {
    canUseTrapOrQuick: (state, _card, playerId) =>
      state.chain.some((l) => l.playerId !== playerId && getCardDef(l.cardId)?.category === 'TRAP'),
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      const p = state.players[playerId];
      if (!p || p.lp <= 500) return 'Không đủ LP (cần > 500 LP).';
      const hasTrapLink = state.chain.some((l) => l.playerId !== playerId && getCardDef(l.cardId)?.category === 'TRAP');
      if (!hasTrapLink) return 'Chỉ kích hoạt để vô hiệu hóa Bẫy địch đang trong chuỗi.';
      return null;
    },
    onActivate: (ctx, { playerId, source }) => {
      markOPT(ctx.state, playerId, source);
      inflictDamage(ctx, playerId, 500, 'Thúy Kiều');
      for (let i = ctx.state.chain.length - 1; i >= 0; i--) {
        const l = ctx.state.chain[i];
        if (l && l.playerId !== playerId && getCardDef(l.cardId)?.category === 'TRAP') {
          l.negated = true;
          break;
        }
      }
    },
  });

  // CHAR_060 Từ Hải (handled in auras.ts & combat.ts)
  registerCardEffect('CHAR_060', {});

  // CHAR_061 Chí Phèo
  registerCardEffect('CHAR_061', {
    onAttackDeclare: (ctx, attacker) => {
      if (!hasFaceUpCardId(ctx.state, attacker.controllerId, 'CHAR_062')) {
        inflictDamage(ctx, attacker.controllerId, 300, 'Chí Phèo rạch mặt');
      }
    },
    onDestroyed: (ctx, card) => {
      inflictDamage(ctx, getOpponentId(ctx.state, card.ownerId), 800, 'Chí Phèo liều mạng', card.ownerId);
    },
  });

  // CHAR_062 Thị Nở
  registerCardEffect('CHAR_062', {
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      if (getOwnMonsters(state, playerId).length === 0) return 'Không có đồng minh trên sân.';
      return null;
    },
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      markOPT(ctx.state, playerId, source);
      const allies = getOwnMonsters(ctx.state, playerId);
      const chiPheo = allies.find((m) => m.cardId === 'CHAR_061');
      const t = pickTarget(ctx.state, targetInstanceIds, chiPheo ? [chiPheo, ...allies] : allies);
      if (t) {
        removeNegativeModifiers(ctx, t.instanceId);
        healLP(ctx, playerId, 600, 'Thị Nở bát cháo hành');
        if (t.cardId === 'CHAR_061') {
          addModifier(ctx, t.instanceId, {
            sourceInstanceId: source.instanceId,
            atkDelta: 0,
            defDelta: 300,
            expiresAt: 'PERMANENT',
          });
        }
      }
    },
  });

  // CHAR_063 Lão Hạc
  registerCardEffect('CHAR_063', {
    onSummon: (ctx, card) => {
      const p = ctx.state.players[card.controllerId];
      if (!p) return;
      const inHand = p.hand.find((id) => ctx.state.cards[id]?.cardId === 'CHAR_064');
      if (inHand) {
        specialSummon(ctx, card.controllerId, inHand, 'FACE_UP_ATK');
      } else {
        searchDeck(ctx, card.controllerId, (c) => c.cardId === 'CHAR_064', 'FIELD_ATK');
      }
    },
    onLeaveField: (ctx, card) => {
      for (const m of getOwnMonsters(ctx.state, card.ownerId)) {
        if (m.cardId === 'CHAR_064') {
          addModifier(ctx, m.instanceId, {
            sourceInstanceId: card.instanceId,
            atkDelta: 1000,
            defDelta: 0,
            expiresAt: 'PERMANENT',
          });
        }
      }
    },
  });

  // CHAR_064 Cậu Vàng (HAND_TRAP)
  registerCardEffect('CHAR_064', {
    canActivate: (state, { playerId }) => {
      if (!state.battleContext || state.battleContext.targetInstanceId !== null) {
        return 'Chỉ kích hoạt khi đối thủ tấn công trực tiếp.';
      }
      if (state.activePlayerId === playerId) return 'Chỉ kích hoạt trong lượt địch.';
      if (getEmptyMonsterSlot(state, playerId) === null) return 'Sân Nhân vật đã đầy.';
      return null;
    },
    onActivate: (ctx, { playerId, source }) => {
      if (specialSummon(ctx, playerId, source.instanceId, 'FACE_UP_DEF') && ctx.state.battleContext) {
        ctx.state.battleContext.redirectedTargetId = source.instanceId;
      }
    },
  });

  // CHAR_065 Chị Dậu
  registerCardEffect('CHAR_065', {
    onSummon: (ctx, card) => {
      const me = ctx.state.players[card.controllerId];
      const opp = ctx.state.players[getOpponentId(ctx.state, card.controllerId)];
      if (me && opp && opp.lp - me.lp >= 2000) {
        const acTarget = getOpponentMonsters(ctx.state, card.controllerId, true).find(
          (m) => getEffectiveAlignment(m) === 'AC',
        );
        if (acTarget) destroyCard(ctx, acTarget.instanceId, 'EFFECT', card.controllerId);
      }
    },
  });

  // CHAR_066 Xuân Tóc Đỏ
  registerCardEffect('CHAR_066', {
    canActivate: (state, { playerId, source }) => checkOPT(state, playerId, source),
    onActivate: (ctx, { playerId, source }) => {
      markOPT(ctx.state, playerId, source);
      const coin = flipCoin(ctx.state.rngSeed);
      ctx.state.rngSeed = coin.nextSeed;
      ctx.events.push({ type: 'COIN_FLIPPED', result: coin.result, playerId });
      if (coin.result === 'HEADS') {
        drawCards(ctx, playerId, 2, true);
      } else {
        drawCards(ctx, getOpponentId(ctx.state, playerId), 1, true);
        changePosition(ctx, source.instanceId, 'FACE_UP_DEF');
      }
    },
  });

  // CHAR_067 Ngựa Sắt Phù Đổng
  registerCardEffect('CHAR_067', {
    onSummon: (ctx, card) => {
      inflictDamage(ctx, getOpponentId(ctx.state, card.controllerId), 400, 'Ngựa Sắt Phù Đổng', card.controllerId);
    },
    canUseCardAsDoubleTribute: (_state, _trib, targetCard) => {
      const d = getCardDef(targetCard.cardId);
      return Boolean(d && (d.id === 'CHAR_004' || d.element === 'KIM'));
    },
  });

  // CHAR_068 Voi Chín Ngà
  registerCardEffect('CHAR_068', {
    canUseCardAsDoubleTribute: (_state, _trib, targetCard) => {
      const d = getCardDef(targetCard.cardId);
      return Boolean(d && (d.id === 'CHAR_003' || d.element === 'THO'));
    },
  });

  // CHAR_069 Gà Chín Cựa
  registerCardEffect('CHAR_069', {
    onSummon: (ctx, card) => {
      for (const m of getOpponentMonsters(ctx.state, card.controllerId)) {
        if (m.position === 'FACE_DOWN_DEF') {
          changePosition(ctx, m.instanceId, 'FACE_UP_DEF');
        }
      }
      for (const st of getOpponentSpellsTraps(ctx.state, card.controllerId)) {
        if (st.position === 'FACE_DOWN') {
          st.position = 'FACE_UP';
        }
      }
    },
  });

  // CHAR_070 Ngựa Chín Hồng Mao
  registerCardEffect('CHAR_070', {
    onTributed: (ctx, card) => {
      drawCards(ctx, card.ownerId, 1, true);
    },
  });

  // CHAR_071 Chim Ăn Khế
  registerCardEffect('CHAR_071', {
    onSummon: (ctx, card) => {
      drawCards(ctx, card.controllerId, 2, true);
      if (!hasFaceUpCardId(ctx.state, card.controllerId, 'CHAR_053')) {
        discardRandomCards(ctx, card.controllerId, 1);
      }
    },
  });

  // CHAR_072 Cóc Kiện Trời
  registerCardEffect('CHAR_072', {
    onActivate: (ctx, { playerId, source, choice }) => {
      sendToGraveyard(ctx, source.instanceId);
      if (choice === 'BUFF_THUY') {
        for (const m of getOwnMonsters(ctx.state, playerId)) {
          if (getEffectiveElement(m) === 'THUY') {
            addModifier(ctx, m.instanceId, {
              sourceInstanceId: source.instanceId,
              atkDelta: 500,
              defDelta: 0,
              expiresAt: 'PERMANENT',
            });
          }
        }
        return;
      }
      const player = ctx.state.players[playerId];
      const fieldFromDeck = player?.deck.find((id) => ctx.state.cards[id]?.cardId === 'FIELD_002');
      if (fieldFromDeck && player) {
        if (player.fieldZone) sendToGraveyard(ctx, player.fieldZone);
        player.deck = player.deck.filter((id) => id !== fieldFromDeck);
        const fc = ctx.state.cards[fieldFromDeck]!;
        fc.zone = 'FIELD_ZONE';
        fc.position = 'FACE_UP';
        player.fieldZone = fieldFromDeck;
      } else {
        for (const m of getOwnMonsters(ctx.state, playerId)) {
          if (getEffectiveElement(m) === 'THUY') {
            addModifier(ctx, m.instanceId, {
              sourceInstanceId: source.instanceId,
              atkDelta: 500,
              defDelta: 0,
              expiresAt: 'PERMANENT',
            });
          }
        }
      }
    },
  });

  // CHAR_073 Cá Chép Hóa Rồng
  registerCardEffect('CHAR_073', {
    canActivate: (state, { playerId, source }) => {
      const canTransform =
        source.turnPlacedOnField < state.turnNumber || source.attachedInstanceIds.length > 0;
      if (!canTransform) return 'Cần tồn tại qua 1 lượt hoặc đang gắn Trang Bị.';
      const p = state.players[playerId];
      const hasExtra001 = p?.extraDeck.some((id) => state.cards[id]?.cardId === 'EXTRA_001');
      const hasHandThuy7 = p?.hand.some((id) => {
        const d = getCardDef(state.cards[id]?.cardId ?? '');
        return d && d.category === 'CHARACTER' && d.element === 'THUY' && (d.level ?? 0) >= 7;
      });
      if (!hasExtra001 && !hasHandThuy7) return 'Không có Rồng Vàng Thăng Long hoặc bài THUY >= 7 sao.';
      return null;
    },
    onActivate: (ctx, { playerId, source }) => {
      sendToGraveyard(ctx, source.instanceId);
      const p = ctx.state.players[playerId]!;
      const extra001 = p.extraDeck.find((id) => ctx.state.cards[id]?.cardId === 'EXTRA_001');
      if (extra001) {
        specialSummon(ctx, playerId, extra001, 'FACE_UP_ATK');
        return;
      }
      const handThuy = p.hand.find((id) => {
        const d = getCardDef(ctx.state.cards[id]?.cardId ?? '');
        return d && d.category === 'CHARACTER' && d.element === 'THUY' && (d.level ?? 0) >= 7;
      });
      if (handThuy) {
        specialSummon(ctx, playerId, handThuy, 'FACE_UP_ATK');
      }
    },
  });

  // CHAR_074 Trâu Vàng (Kim Ngưu)
  registerCardEffect('CHAR_074', {
    onSummon: (ctx, card) => {
      const targets: CardInstance[] = [];
      for (const pid of ctx.state.playerOrder) {
        const p = ctx.state.players[pid];
        if (!p) continue;
        if (p.fieldZone && ctx.state.cards[p.fieldZone]) targets.push(ctx.state.cards[p.fieldZone]!);
        for (const stId of p.spellTrapZones) {
          if (!stId) continue;
          const st = ctx.state.cards[stId];
          if (st && isCardFaceUp(st) && getCardDef(st.cardId)?.subType === 'CONTINUOUS') {
            targets.push(st);
          }
        }
      }
      if (targets[0]) destroyCard(ctx, targets[0].instanceId, 'EFFECT', card.controllerId);
    },
  });

  // CHAR_075 Thủy Tinh
  registerCardEffect('CHAR_075', {
    onSummon: (ctx, card) => {
      for (const st of getOpponentSpellsTraps(ctx.state, card.controllerId)) {
        bounceToHand(ctx, st.instanceId);
      }
    },
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      const myAtk = computeEffectiveStats(state, source.instanceId).atk;
      const valid = getOpponentMonsters(state, playerId, true).filter(
        (m) => computeEffectiveStats(state, m.instanceId).def < myAtk,
      );
      if (valid.length === 0) return 'Không có Nhân vật địch có DEF < ATK của Thủy Tinh.';
      return null;
    },
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      markOPT(ctx.state, playerId, source);
      const myAtk = computeEffectiveStats(ctx.state, source.instanceId).atk;
      const valid = getOpponentMonsters(ctx.state, playerId, true).filter(
        (m) => computeEffectiveStats(ctx.state, m.instanceId).def < myAtk,
      );
      const t = pickTarget(ctx.state, targetInstanceIds, valid);
      if (t) destroyCard(ctx, t.instanceId, 'EFFECT', playerId);
    },
  });

  // CHAR_076 Ngư Tinh
  registerCardEffect('CHAR_076', {
    onDestroyEnemy: (ctx, attacker) => {
      discardRandomCards(ctx, getOpponentId(ctx.state, attacker.controllerId), 1);
    },
  });

  // CHAR_077 Hồ Tinh (Cáo 9 Đuôi)
  registerCardEffect('CHAR_077', {
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      const valid = getOpponentMonsters(state, playerId, true).filter(
        (m) => computeEffectiveStats(state, m.instanceId).atk <= 2400,
      );
      if (valid.length === 0) return 'Không có Nhân vật địch ATK <= 2400.';
      if (getEmptyMonsterSlot(state, playerId) === null) return 'Sân mình đã đầy.';
      return null;
    },
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      markOPT(ctx.state, playerId, source);
      const valid = getOpponentMonsters(ctx.state, playerId, true).filter(
        (m) => computeEffectiveStats(ctx.state, m.instanceId).atk <= 2400,
      );
      const t = pickTarget(ctx.state, targetInstanceIds, valid);
      if (t) stealControl(ctx, t.instanceId, playerId, true);
    },
  });

  // CHAR_078 Mộc Tinh (Xương Cuồng)
  registerCardEffect('CHAR_078', {
    onStandby: (ctx, card) => {
      if (card.zone !== 'GRAVEYARD') return;
      if (getEmptyMonsterSlot(ctx.state, card.ownerId) === null) return;
      const p = ctx.state.players[card.ownerId];
      if (!p) return;
      const fodder = p.graveyard
        .filter((id) => id !== card.instanceId)
        .filter((id) => {
          const el = getCardDef(ctx.state.cards[id]?.cardId ?? '')?.element;
          return el === 'MOC' || el === 'MA';
        });
      if (fodder.length >= 2) {
        banishCard(ctx, fodder[0]!);
        banishCard(ctx, fodder[1]!);
        specialSummon(ctx, card.ownerId, card.instanceId, 'FACE_UP_ATK');
      }
    },
  });

  // CHAR_079 Chằn Tinh
  registerCardEffect('CHAR_079', {
    onSummon: (ctx, card) => {
      const candidates = getOpponentMonsters(ctx.state, card.controllerId, true).filter(
        (m) => (getCardDef(m.cardId)?.level ?? 99) <= 4,
      );
      const t = candidates[0];
      if (t) {
        const opp = ctx.state.players[t.controllerId];
        if (opp && t.slotIndex !== undefined) opp.monsterZones[t.slotIndex] = null;
        t.zone = 'SPELL_TRAP_ZONE';
        t.equippedToInstanceId = card.instanceId;
        card.attachedInstanceIds.push(t.instanceId);
      }
    },
  });

  // CHAR_080 Đại Bàng Tinh
  registerCardEffect('CHAR_080', {
    onSummon: (ctx, card) => {
      const oppMonsters = getOpponentMonsters(ctx.state, card.controllerId);
      if (oppMonsters[0]) {
        const t = oppMonsters[0];
        card.linkedInstanceIds = [t.instanceId];
        banishCard(ctx, t.instanceId);
      }
    },
    onLeaveField: (ctx, card) => {
      for (const tid of card.linkedInstanceIds ?? []) {
        const t = ctx.state.cards[tid];
        if (t && t.zone === 'BANISHED') {
          specialSummon(ctx, t.ownerId, t.instanceId, 'FACE_UP_ATK');
        }
      }
      card.linkedInstanceIds = [];
    },
  });

  // CHAR_081 Ma Da
  registerCardEffect('CHAR_081', {
    onDestroyed: (ctx, card, reason) => {
      if (reason === 'BATTLE' && ctx.state.battleContext) {
        const killerId =
          ctx.state.battleContext.attackerInstanceId === card.instanceId
            ? ctx.state.battleContext.targetInstanceId
            : ctx.state.battleContext.attackerInstanceId;
        if (killerId && ctx.state.cards[killerId]?.zone === 'MONSTER_ZONE') {
          destroyCard(ctx, killerId, 'EFFECT', card.ownerId);
        }
      }
    },
  });

  // CHAR_082 Ma Trơi
  registerCardEffect('CHAR_082', {
    onFlip: (ctx, card) => {
      if (ctx.state.battleContext && ctx.state.battleContext.targetInstanceId === card.instanceId) {
        const att = ctx.state.cards[ctx.state.battleContext.attackerInstanceId];
        ctx.state.battleContext.attackNegated = true;
        if (att) {
          addModifier(ctx, att.instanceId, {
            sourceInstanceId: card.instanceId,
            atkDelta: -500,
            defDelta: 0,
            expiresAt: 'PERMANENT',
          });
        }
      }
    },
  });

  // CHAR_083 Ma Xó
  registerCardEffect('CHAR_083', {
    onSendToGY: (ctx, card) => {
      const oppId = getOpponentId(ctx.state, card.ownerId);
      const slot = getEmptyMonsterSlot(ctx.state, oppId);
      if (slot !== null) {
        lockMonsterSlot(ctx, oppId, slot, 2);
      }
    },
  });

  // CHAR_084 Quỷ Nhập Tràng
  registerCardEffect('CHAR_084', {
    onDestroyed: (ctx, card, reason) => {
      if (reason === 'EFFECT') {
        scheduleDelayedEffect(ctx.state, {
          triggerPhase: 'END',
          triggerTurn: ctx.state.turnNumber,
          ownerId: card.ownerId,
          sourceInstanceId: card.instanceId,
          cardId: 'CHAR_084',
          effectKey: 'QUY_NHAP_TRANG_REBORN',
          targetInstanceId: card.instanceId,
        });
      }
    },
    onDelayedEffect: (ctx, key, payload) => {
      if (key === 'QUY_NHAP_TRANG_REBORN' && typeof payload.targetInstanceId === 'string') {
        const c = ctx.state.cards[payload.targetInstanceId];
        if (c && c.zone === 'GRAVEYARD' && specialSummon(ctx, c.ownerId, c.instanceId, 'FACE_UP_ATK')) {
          addModifier(ctx, c.instanceId, {
            sourceInstanceId: c.instanceId,
            atkDelta: 300,
            defDelta: 0,
            expiresAt: 'PERMANENT',
          });
        }
      }
    },
  });

  // CHAR_085 Ông Ba Bị (Aura handled in auras.ts)
  registerCardEffect('CHAR_085', {});

  // CHAR_086 Ma Lai (LP heal on battle damage handled in combat.ts)
  registerCardEffect('CHAR_086', {});

  // CHAR_087 Thần Trùng (Aura mill + 500 LP handled in primitives.ts sendToGraveyard)
  registerCardEffect('CHAR_087', {});

  // CHAR_088 Ma Bóng Đè
  registerCardEffect('CHAR_088', {
    onSummon: (ctx, card) => {
      const t = getOpponentMonsters(ctx.state, card.controllerId)[0];
      if (t) {
        t.cannotAttackTurns = 999;
        t.cannotChangePosition = true;
        t.cannotBeTributed = true;
        card.linkedInstanceIds = [t.instanceId];
      }
    },
    onLeaveField: (ctx, card) => {
      for (const tid of card.linkedInstanceIds ?? []) {
        const t = ctx.state.cards[tid];
        if (t) {
          t.cannotAttackTurns = 0;
          t.cannotChangePosition = false;
          t.cannotBeTributed = false;
        }
      }
      card.linkedInstanceIds = [];
    },
  });

  // CHAR_089 Rắn Hổ Mây Khổng Lồ (Poison counter handled in combat.ts & phases.ts)
  registerCardEffect('CHAR_089', {});

  // CHAR_090 Tướng Giặc Ân
  registerCardEffect('CHAR_090', {
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      if (getEmptyMonsterSlot(state, playerId) === null) return 'Sân Nhân vật đã đầy.';
      return null;
    },
    onActivate: (ctx, { playerId, source }) => {
      markOPT(ctx.state, playerId, source);
      spawnToken(ctx, playerId, {
        name: 'Quân Giặc',
        element: 'KIM',
        alignment: 'AC',
        atk: 1000,
        def: 1000,
      });
    },
    onDamageCalc: (_ctx, attacker, defender, ref) => {
      if (defender?.cardId === 'CHAR_090' && attacker.cardId === 'CHAR_004') {
        ref.defenderBonus -= 1000;
      }
    },
  });

  // CHAR_091 Lý Thông
  registerCardEffect('CHAR_091', {
    canActivate: (state, { playerId, source }) => {
      const opt = checkOPT(state, playerId, source);
      if (opt) return opt;
      const others = getOwnMonsters(state, playerId).filter((m) => m.instanceId !== source.instanceId);
      if (others.length === 0) return 'Cần 1 Nhân vật khác phe mình để hiến tế.';
      return null;
    },
    onActivate: (ctx, { playerId, source, tributeInstanceIds }) => {
      markOPT(ctx.state, playerId, source);
      const others = getOwnMonsters(ctx.state, playerId).filter((m) => m.instanceId !== source.instanceId);
      const trib = pickTarget(ctx.state, tributeInstanceIds, others);
      if (!trib) return;
      const baseAtk = getCardDef(trib.cardId)?.baseAtk ?? 0;
      sendToGraveyard(ctx, trib.instanceId);
      addModifier(ctx, source.instanceId, {
        sourceInstanceId: source.instanceId,
        atkDelta: baseAtk,
        defDelta: 0,
        expiresAt: 'END_OF_TURN',
      });
      drawCards(ctx, playerId, 1, true);
    },
  });

  // CHAR_092 Mẹ Cám
  registerCardEffect('CHAR_092', {
    onSummon: (ctx, card) => {
      const oppId = getOpponentId(ctx.state, card.controllerId);
      const opp = ctx.state.players[oppId];
      if (opp && opp.hand.length > 0) {
        const randId = opp.hand[0];
        if (randId) shuffleIntoDeck(ctx, randId, false);
      }
    },
  });

  // CHAR_093 Cám
  registerCardEffect('CHAR_093', {
    onDestroyed: (ctx, card) => {
      searchDeck(ctx, card.ownerId, (c) => c.cardId === 'CHAR_092', 'HAND');
    },
  });

  // CHAR_094 Bá Kiến
  registerCardEffect('CHAR_094', {
    onOpponentSummon: (ctx, listenerCard, summonedCard) => {
      inflictDamage(ctx, summonedCard.controllerId, 300, 'Bá Kiến bóc lột', listenerCard.controllerId);
    },
  });

  // CHAR_095 Lý Cường
  registerCardEffect('CHAR_095', {
    canSpecialSummonFromHand: (state, card) => hasFaceUpCardId(state, card.controllerId, 'CHAR_094'),
    onSummon: (ctx, card) => {
      if (hasFaceUpCardId(ctx.state, card.controllerId, 'CHAR_094')) {
        const st = getOpponentSpellsTraps(ctx.state, card.controllerId)[0];
        if (st) destroyCard(ctx, st.instanceId, 'EFFECT', card.controllerId);
      }
    },
  });

  // CHAR_096 Người Anh Tham Lam
  registerCardEffect('CHAR_096', {
    onSummon: (ctx, card) => {
      drawCards(ctx, card.controllerId, 3, true);
      scheduleDelayedEffect(ctx.state, {
        triggerPhase: 'END',
        triggerTurn: ctx.state.turnNumber,
        ownerId: card.controllerId,
        sourceInstanceId: card.instanceId,
        cardId: 'CHAR_096',
        effectKey: 'NGUOI_ANH_PENALTY',
      });
    },
    onDelayedEffect: (ctx, key, payload) => {
      if (key === 'NGUOI_ANH_PENALTY' && typeof payload.ownerId === 'string') {
        discardRandomCards(ctx, payload.ownerId, 2);
        inflictDamage(ctx, payload.ownerId, 1000, 'Người Anh Tham Lam');
      }
    },
  });

  // CHAR_097 Phú Ông (Handled in reducer.ts ACTIVATE_SPELL)
  registerCardEffect('CHAR_097', {});

  // CHAR_098 Mã Giám Sinh
  registerCardEffect('CHAR_098', {
    onSummon: (ctx, card) => {
      const target = getOpponentMonsters(ctx.state, card.controllerId, true).find((m) => {
        const lv = getCardDef(m.cardId)?.level ?? 99;
        return getEffectiveAlignment(m) === 'THIEN' && lv <= 3;
      });
      if (target && stealControl(ctx, target.instanceId, card.controllerId, true)) {
        target.cannotDirectAttack = true;
      }
    },
  });

  // CHAR_099 Tú Bà (Aura handled in auras.ts)
  registerCardEffect('CHAR_099', {});

  // CHAR_100 Sở Khanh
  registerCardEffect('CHAR_100', {
    onBeingAttacked: (ctx, defender) => {
      if (ctx.state.battleContext) {
        ctx.state.battleContext.attackNegated = true;
        const allies = getOwnMonsters(ctx.state, defender.controllerId).filter(
          (m) => m.instanceId !== defender.instanceId,
        );
        bounceToHand(ctx, defender.instanceId);
        if (allies[0]) {
          addModifier(ctx, allies[0].instanceId, {
            sourceInstanceId: defender.instanceId,
            atkDelta: -500,
            defDelta: 0,
            expiresAt: 'PERMANENT',
          });
        }
        return true;
      }
      return false;
    },
  });

  // --- EXTRA DECK ---
  // EXTRA_001 Rồng Vàng Thăng Long
  registerCardEffect('EXTRA_001', {
    onSummon: (ctx, card) => {
      const targets = [...getOpponentMonsters(ctx.state, card.controllerId), ...getOpponentSpellsTraps(ctx.state, card.controllerId)];
      if (targets[0]) destroyCard(ctx, targets[0].instanceId, 'EFFECT', card.controllerId);
    },
  });

  // EXTRA_002 Hợp Thể Lạc Hồng
  registerCardEffect('EXTRA_002', {
    canUseTrapOrQuick: () => true,
    canActivate: (state, { playerId, source }) => checkOPT(state, playerId, source),
    onActivate: (ctx, { playerId, source }) => {
      markOPT(ctx.state, playerId, source);
      healLP(ctx, playerId, 1000, 'Hợp Thể Lạc Hồng');
      drawCards(ctx, playerId, 1, true);
      for (let i = ctx.state.chain.length - 1; i >= 0; i--) {
        const l = ctx.state.chain[i];
        if (l && l.playerId !== playerId) {
          l.negated = true;
          break;
        }
      }
    },
  });

  // EXTRA_003 Tứ Đại Yêu Thần
  registerCardEffect('EXTRA_003', {
    onSummon: (ctx, card) => {
      inflictDamage(ctx, getOpponentId(ctx.state, card.controllerId), 1000, 'Tứ Đại Yêu Thần', card.controllerId);
      const oppLow = getOpponentMonsters(ctx.state, card.controllerId).filter(
        (m) => (getCardDef(m.cardId)?.level ?? 99) <= 4,
      );
      for (const m of oppLow) {
        destroyCard(ctx, m.instanceId, 'EFFECT', card.controllerId);
      }
    },
  });
}
