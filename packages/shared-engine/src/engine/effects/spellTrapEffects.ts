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
  negateEffect,
  removeNegativeModifiers,
  scheduleDelayedEffect,
  searchDeck,
  sendToGraveyard,
  shuffleIntoDeck,
  spawnToken,
  specialSummon,
} from '../primitives.js';
import {
  computeEffectiveStats,
  getEffectiveAlignment,
  getEffectiveElement,
  hasFaceUpCardId,
  isCardFaceUp,
} from '../stats.js';

function getFaceUpMonsters(
  state: GameState,
  playerId?: string,
  filter?: (c: CardInstance) => boolean,
): CardInstance[] {
  const pids = playerId ? [playerId] : state.playerOrder;
  const res: CardInstance[] = [];
  for (const pid of pids) {
    const p = state.players[pid];
    if (!p) continue;
    for (const id of p.monsterZones) {
      if (!id) continue;
      const c = state.cards[id];
      if (c && isCardFaceUp(c) && (!filter || filter(c))) res.push(c);
    }
  }
  return res;
}

function getAllMonstersOnSide(state: GameState, playerId: string): CardInstance[] {
  const p = state.players[playerId];
  if (!p) return [];
  return p.monsterZones
    .map((id) => (id ? state.cards[id] : undefined))
    .filter((c): c is CardInstance => Boolean(c));
}

function getAllSpellsTrapsOnSide(state: GameState, playerId: string): CardInstance[] {
  const p = state.players[playerId];
  if (!p) return [];
  const res: CardInstance[] = [];
  for (const id of p.spellTrapZones) {
    if (id && state.cards[id]) res.push(state.cards[id]!);
  }
  if (p.fieldZone && state.cards[p.fieldZone]) res.push(state.cards[p.fieldZone]!);
  return res;
}

function pick(candidates: CardInstance[], targetIds?: string[]): CardInstance | undefined {
  if (targetIds && targetIds[0]) {
    const found = candidates.find((c) => c.instanceId === targetIds[0]);
    if (found) return found;
  }
  return candidates[0];
}

function attachEquip(ctx: EngineContext, equip: CardInstance, target: CardInstance): void {
  equip.equippedToInstanceId = target.instanceId;
  if (!target.attachedInstanceIds.includes(equip.instanceId)) {
    target.attachedInstanceIds.push(equip.instanceId);
  }
  appendLog(
    ctx.state,
    `${getCardDef(equip.cardId)?.name ?? equip.cardId} được trang bị cho ${getCardDef(target.cardId)?.name ?? target.cardId}!`,
  );
}

function matchFusionMaterials(
  state: GameState,
  extraCardId: string,
  materials: CardInstance[],
): boolean {
  if (materials.length !== 2) return false;
  const [m1, m2] = [materials[0]!, materials[1]!];
  if (m1.instanceId === m2.instanceId) return false;
  const d1 = getCardDef(m1.cardId);
  const d2 = getCardDef(m2.cardId);
  if (!d1 || !d2) return false;

  if (extraCardId === 'EXTRA_001') {
    const hasCarp = m1.cardId === 'CHAR_073' || m2.cardId === 'CHAR_073';
    const other = m1.cardId === 'CHAR_073' ? m2 : m1;
    const el = getEffectiveElement(other);
    return hasCarp && (el === 'THUY' || el === 'THAN');
  }
  if (extraCardId === 'EXTRA_002') {
    const ids = new Set([m1.cardId, m2.cardId]);
    return ids.has('CHAR_001') && ids.has('CHAR_002');
  }
  if (extraCardId === 'EXTRA_003') {
    return (
      d1.tags.includes('YEU_MA') &&
      (d1.level ?? 0) >= 7 &&
      d2.tags.includes('YEU_MA') &&
      (d2.level ?? 0) >= 7
    );
  }
  return false;
}

export function registerAllSpellTrapEffects(): void {
  // SPELL_001 Hịch Tướng Sĩ
  registerCardEffect('SPELL_001', {
    onActivate: (ctx, { playerId, source }) => {
      const allies = getFaceUpMonsters(ctx.state, playerId, (c) => {
        const d = getCardDef(c.cardId);
        return getEffectiveAlignment(c) === 'THIEN' || (d?.tags.includes('ANH_HUNG') ?? false);
      });
      for (const m of allies) {
        addModifier(ctx, m.instanceId, {
          sourceInstanceId: source.instanceId,
          atkDelta: 600,
          defDelta: 0,
          expiresAt: 'END_OF_TURN',
        });
      }
      if (hasFaceUpCardId(ctx.state, playerId, 'CHAR_024')) {
        drawCards(ctx, playerId, 1, true);
      }
    },
  });

  // SPELL_002 Hợp Bích Huyền Tích
  registerCardEffect('SPELL_002', {
    canActivate: (state, { playerId, targetInstanceIds }) => {
      const p = state.players[playerId];
      if (!p) return 'Không hợp lệ.';
      const pool = [
        ...p.hand.map((id) => state.cards[id]).filter((c): c is CardInstance => Boolean(c)),
        ...getAllMonstersOnSide(state, playerId),
      ];
      if (targetInstanceIds && targetInstanceIds.length >= 3) {
        const extra = state.cards[targetInstanceIds[0]!];
        const m1 = state.cards[targetInstanceIds[1]!];
        const m2 = state.cards[targetInstanceIds[2]!];
        if (!extra || !m1 || !m2) return 'Nguyên liệu Hợp Bích không hợp lệ.';
        if (!matchFusionMaterials(state, extra.cardId, [m1, m2])) {
          return 'Nguyên liệu không khớp điều kiện Hợp Bích.';
        }
        return null;
      }
      // Auto-check if any Extra Deck card is fusible
      for (const exId of p.extraDeck) {
        const ex = state.cards[exId];
        if (!ex) continue;
        for (let i = 0; i < pool.length; i++) {
          for (let j = i + 1; j < pool.length; j++) {
            if (matchFusionMaterials(state, ex.cardId, [pool[i]!, pool[j]!])) return null;
          }
        }
      }
      return 'Không đủ nguyên liệu Hợp Bích trên tay/sân.';
    },
    onActivate: (ctx, { playerId, targetInstanceIds }) => {
      const p = ctx.state.players[playerId]!;
      let extra: CardInstance | undefined;
      let mat1: CardInstance | undefined;
      let mat2: CardInstance | undefined;

      if (targetInstanceIds && targetInstanceIds.length >= 3) {
        extra = ctx.state.cards[targetInstanceIds[0]!];
        mat1 = ctx.state.cards[targetInstanceIds[1]!];
        mat2 = ctx.state.cards[targetInstanceIds[2]!];
      } else {
        const pool = [
          ...p.hand.map((id) => ctx.state.cards[id]).filter((c): c is CardInstance => Boolean(c)),
          ...getAllMonstersOnSide(ctx.state, playerId),
        ];
        outer: for (const exId of p.extraDeck) {
          const ex = ctx.state.cards[exId];
          if (!ex) continue;
          for (let i = 0; i < pool.length; i++) {
            for (let j = i + 1; j < pool.length; j++) {
              if (matchFusionMaterials(ctx.state, ex.cardId, [pool[i]!, pool[j]!])) {
                extra = ex;
                mat1 = pool[i]!;
                mat2 = pool[j]!;
                break outer;
              }
            }
          }
        }
      }

      if (extra && mat1 && mat2 && matchFusionMaterials(ctx.state, extra.cardId, [mat1, mat2])) {
        sendToGraveyard(ctx, mat1.instanceId);
        sendToGraveyard(ctx, mat2.instanceId);
        specialSummon(ctx, playerId, extra.instanceId, 'FACE_UP_ATK');
      }
    },
  });

  // SPELL_003 Chiêu Hồn Từ Âm Phủ
  registerCardEffect('SPELL_003', {
    canActivate: (state, { playerId }) => {
      if (getEmptyMonsterSlot(state, playerId) === null) return 'Sân Nhân vật đã đầy.';
      const hasTarget = state.playerOrder.some((pid) =>
        state.players[pid]?.graveyard.some((id) => {
          const c = state.cards[id];
          const d = c ? getCardDef(c.cardId) : undefined;
          return d && d.category === 'CHARACTER' && d.id !== 'CHAR_009' && (d.level ?? 99) <= 8;
        }),
      );
      if (!hasTarget) return 'Không có Nhân vật <= 8 sao dưới Âm Phủ.';
      return null;
    },
    onActivate: (ctx, { playerId, targetInstanceIds }) => {
      const candidates: CardInstance[] = [];
      for (const pid of ctx.state.playerOrder) {
        for (const id of ctx.state.players[pid]?.graveyard ?? []) {
          const c = ctx.state.cards[id];
          const d = c ? getCardDef(c.cardId) : undefined;
          if (c && d && d.category === 'CHARACTER' && d.id !== 'CHAR_009' && (d.level ?? 99) <= 8) {
            candidates.push(c);
          }
        }
      }
      const t = pick(candidates, targetInstanceIds);
      if (t) specialSummon(ctx, playerId, t.instanceId, 'FACE_UP_ATK');
    },
  });

  // SPELL_004 Bão Lốc Biển Đông
  registerCardEffect('SPELL_004', {
    onActivate: (ctx, { playerId, source }) => {
      for (const pid of ctx.state.playerOrder) {
        for (const st of getAllSpellsTrapsOnSide(ctx.state, pid)) {
          if (st.instanceId !== source.instanceId) {
            destroyCard(ctx, st.instanceId, 'EFFECT', playerId);
          }
        }
      }
    },
  });

  // SPELL_005 Sét Đánh Thiên Lôi
  registerCardEffect('SPELL_005', {
    canActivate: (state, { playerId, source }) => {
      const p = state.players[playerId];
      const otherHand = p?.hand.filter((id) => id !== source.instanceId) ?? [];
      if (otherHand.length === 0) return 'Cần ít nhất 1 lá trên tay để bỏ.';
      const oppId = getOpponentId(state, playerId);
      const targets = getAllMonstersOnSide(state, oppId).filter((m) => m.position === 'FACE_UP_ATK');
      if (targets.length === 0) return 'Đối thủ không có Nhân vật ở thế Công ngửa.';
      return null;
    },
    onActivate: (ctx, { playerId, discardInstanceIds }) => {
      const p = ctx.state.players[playerId]!;
      const discId = discardInstanceIds?.[0] ?? p.hand[0];
      if (discId) sendToGraveyard(ctx, discId);
      const oppId = getOpponentId(ctx.state, playerId);
      for (const m of getAllMonstersOnSide(ctx.state, oppId)) {
        if (m.position === 'FACE_UP_ATK') {
          destroyCard(ctx, m.instanceId, 'EFFECT', playerId);
        }
      }
    },
  });

  // SPELL_006 Mâm Ngũ Quả
  registerCardEffect('SPELL_006', {
    canActivate: (state, { playerId }) => {
      if ((state.players[playerId]?.deck.length ?? 0) < 2) return 'Deck cần ít nhất 2 lá.';
      return null;
    },
    onActivate: (ctx, { playerId, targetInstanceIds }) => {
      drawCards(ctx, playerId, 2, true);
      const p = ctx.state.players[playerId];
      if (p && p.hand.length > 0) {
        const retId = (targetInstanceIds?.[0] && p.hand.includes(targetInstanceIds[0]) ? targetInstanceIds[0] : p.hand[0])!;
        shuffleIntoDeck(ctx, retId, true);
      }
    },
  });

  // SPELL_007 Chén Rượu Thề
  registerCardEffect('SPELL_007', {
    canActivate: (state, { playerId }) => {
      const oppId = getOpponentId(state, playerId);
      if (getFaceUpMonsters(state, playerId).length === 0 || getFaceUpMonsters(state, oppId).length === 0) {
        return 'Cả hai bên đều phải có Nhân vật ngửa trên sân.';
      }
      return null;
    },
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      const oppId = getOpponentId(ctx.state, playerId);
      const own = getFaceUpMonsters(ctx.state, playerId);
      const opp = getFaceUpMonsters(ctx.state, oppId);
      const tOwn = targetInstanceIds?.[0] ? own.find((c) => c.instanceId === targetInstanceIds[0]) ?? own[0] : own[0];
      const tOpp = targetInstanceIds?.[1] ? opp.find((c) => c.instanceId === targetInstanceIds[1]) ?? opp[0] : opp[0];
      if (tOwn) {
        addModifier(ctx, tOwn.instanceId, {
          sourceInstanceId: source.instanceId,
          atkDelta: 500,
          defDelta: 0,
          expiresAt: 'PERMANENT',
        });
      }
      if (tOpp) {
        addModifier(ctx, tOpp.instanceId, {
          sourceInstanceId: source.instanceId,
          atkDelta: 500,
          defDelta: 0,
          expiresAt: 'PERMANENT',
        });
      }
    },
  });

  // SPELL_008 Phép Thanh Tẩy
  registerCardEffect('SPELL_008', {
    canActivate: (state) => {
      const ac = getFaceUpMonsters(state, undefined, (c) => getEffectiveAlignment(c) === 'AC');
      if (ac.length === 0) return 'Không có Nhân vật AC ngửa trên sân.';
      return null;
    },
    onActivate: (ctx, { playerId, targetInstanceIds }) => {
      const ac = getFaceUpMonsters(ctx.state, undefined, (c) => getEffectiveAlignment(c) === 'AC');
      const t = pick(ac, targetInstanceIds);
      if (t) destroyCard(ctx, t.instanceId, 'EFFECT', playerId);
      healLP(ctx, playerId, 500, 'Phép Thanh Tẩy');
    },
  });

  // SPELL_009 Trống Đồng Đông Sơn
  registerCardEffect('SPELL_009', {
    canActivate: (state, { source }) => {
      if (source.zone === 'SPELL_TRAP_ZONE' && isCardFaceUp(source)) {
        if ((source.counters.amVang ?? 0) < 3) return 'Cần 3 ấn Âm Vang để tìm bài.';
      }
      return null;
    },
    onActivate: (ctx, { playerId, source }) => {
      if ((source.counters.amVang ?? 0) >= 3) {
        addCounter(ctx, source.instanceId, 'amVang', -3);
        searchDeck(
          ctx,
          playerId,
          (c) => {
            const d = getCardDef(c.cardId);
            return Boolean(d && (d.tags.includes('ANH_HUNG') || d.tags.includes('TU_BAT_TU')));
          },
          'HAND',
        );
      }
    },
  });

  // SPELL_010 Cờ Lau Tập Trận
  registerCardEffect('SPELL_010', {
    canActivate: (state, { playerId }) => {
      if (getEmptyMonsterSlot(state, playerId) === null) return 'Không có ô Nhân vật trống.';
      return null;
    },
    onActivate: (ctx, { playerId }) => {
      for (let i = 0; i < 2; i++) {
        spawnToken(
          ctx,
          playerId,
          { name: 'Cờ Lau', element: 'THO', alignment: 'TRUNG_LAP', atk: 0, def: 1000 },
          'FACE_UP_DEF',
        );
      }
    },
  });

  // SPELL_011 Thần Tốc Hành Quân
  registerCardEffect('SPELL_011', {
    canActivate: (state, { playerId }) => {
      if (getFaceUpMonsters(state, playerId).length === 0) return 'Không có Nhân vật ngửa phe mình.';
      return null;
    },
    onActivate: (ctx, { playerId, targetInstanceIds }) => {
      const t = pick(getFaceUpMonsters(ctx.state, playerId), targetInstanceIds);
      if (t) {
        t.attacksRemaining += 1;
      }
    },
  });

  // SPELL_012 Khắc Nhập Khắc Xuất
  registerCardEffect('SPELL_012', {
    canActivate: (state) => {
      if (getFaceUpMonsters(state).length === 0) return 'Không có Nhân vật trên sân.';
      return null;
    },
    onActivate: (ctx, { targetInstanceIds }) => {
      const mons = getFaceUpMonsters(ctx.state);
      const t = pick(mons, targetInstanceIds);
      if (t) {
        const nextPos = t.position === 'FACE_UP_ATK' ? 'FACE_UP_DEF' : 'FACE_UP_ATK';
        changePosition(ctx, t.instanceId, nextPos);
        negateEffect(ctx, t.instanceId, ctx.state.turnNumber);
      }
    },
  });

  // SPELL_013 Đốt Trại Địch
  registerCardEffect('SPELL_013', {
    onActivate: (ctx, { playerId, targetInstanceIds }) => {
      const oppId = getOpponentId(ctx.state, playerId);
      inflictDamage(ctx, oppId, 800, 'Đốt Trại Địch', playerId);
      const setST = getAllSpellsTrapsOnSide(ctx.state, oppId).filter((c) => c.position === 'FACE_DOWN');
      const t = pick(setST, targetInstanceIds);
      if (t) destroyCard(ctx, t.instanceId, 'EFFECT', playerId);
    },
  });

  // SPELL_014 Bát Cháo Giải Độc
  registerCardEffect('SPELL_014', {
    onActivate: (ctx, { playerId, targetInstanceIds }) => {
      healLP(ctx, playerId, 1200, 'Bát Cháo Giải Độc');
      const t = pick(getFaceUpMonsters(ctx.state, playerId), targetInstanceIds);
      if (t) removeNegativeModifiers(ctx, t.instanceId);
    },
  });

  // --- EQUIPS (EQUIP_001 - EQUIP_008) ---
  function registerEquip(
    id: string,
    filter: (c: CardInstance) => boolean,
    extra: Partial<Parameters<typeof registerCardEffect>[1]> = {},
  ): void {
    registerCardEffect(id, {
      canActivate: (state, { playerId, targetInstanceIds }) => {
        const candidates = getFaceUpMonsters(state, playerId, filter);
        if (targetInstanceIds?.[0]) {
          if (!candidates.some((c) => c.instanceId === targetInstanceIds[0])) {
            return 'Mục tiêu trang bị không thỏa điều kiện.';
          }
          return null;
        }
        if (candidates.length === 0) return 'Không có Nhân vật hợp lệ để trang bị.';
        return null;
      },
      onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
        const candidates = getFaceUpMonsters(ctx.state, playerId, filter);
        const t = pick(candidates, targetInstanceIds);
        if (t) {
          attachEquip(ctx, source, t);
          if (id === 'EQUIP_007') {
            scheduleDelayedEffect(ctx.state, {
              triggerPhase: 'END',
              triggerTurn: ctx.state.turnNumber + 2,
              ownerId: playerId,
              sourceInstanceId: source.instanceId,
              cardId: 'EQUIP_007',
              effectKey: 'EXPIRE_AO_TANG_HINH',
              targetInstanceId: source.instanceId,
            });
          }
        } else {
          sendToGraveyard(ctx, source.instanceId);
        }
      },
      ...extra,
    });
  }

  registerEquip('EQUIP_001', (c) => {
    const al = getEffectiveAlignment(c);
    return al === 'THIEN' || al === 'TRUNG_LAP';
  });

  registerEquip('EQUIP_002', () => true);

  registerEquip('EQUIP_003', () => true, {
    onEquipDestroyEnemy: (ctx, equip) => {
      inflictDamage(ctx, getOpponentId(ctx.state, equip.controllerId), 500, 'Roi Sắt Phù Đổng', equip.controllerId);
    },
  });

  registerEquip('EQUIP_004', () => true);

  registerEquip('EQUIP_005', () => true, {
    onEquipEndPhase: (ctx, equip) => {
      healLP(ctx, equip.controllerId, 500, 'Niêu Cơm Thạch Sanh');
      const p = ctx.state.players[equip.controllerId];
      if (p && p.hand.length <= 2) {
        drawCards(ctx, equip.controllerId, 1, true);
      }
    },
  });

  registerEquip('EQUIP_006', (c) => (getCardDef(c.cardId)?.level ?? 99) <= 4, {
    onEquipBeingAttacked: (ctx, equip, _equipped, attacker) => {
      inflictDamage(ctx, attacker.controllerId, 600, 'Quạt Mo Thằng Bờm', equip.controllerId);
    },
  });

  registerEquip('EQUIP_007', () => true);

  registerEquip('EQUIP_008', (c) => getEffectiveAlignment(c) === 'THIEN', {
    onEquipAttack: (_ctx, _equip, equipped, target, ref) => {
      if (target && getEffectiveAlignment(target) === 'AC') {
        const baseAtk = getCardDef(equipped.cardId)?.baseAtk ?? 0;
        ref.attackerBonus += baseAtk;
      }
    },
  });

  // --- FIELD SPELLS (FIELD_001 - FIELD_006) ---
  registerCardEffect('FIELD_001', { onActivate: () => {} });

  registerCardEffect('FIELD_002', {
    canActivate: () => null,
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      // Initial activation doesn't bounce unless activated as ignition OPT
      if (source.turnPlacedOnField < ctx.state.turnNumber || targetInstanceIds?.length) {
        const oppId = getOpponentId(ctx.state, playerId);
        const setCards = [
          ...getAllMonstersOnSide(ctx.state, oppId).filter((m) => m.position === 'FACE_DOWN_DEF'),
          ...getAllSpellsTrapsOnSide(ctx.state, oppId).filter((s) => s.position === 'FACE_DOWN'),
        ];
        const t = pick(setCards, targetInstanceIds);
        if (t) bounceToHand(ctx, t.instanceId);
      }
    },
  });

  registerCardEffect('FIELD_003', { onActivate: () => {} });
  registerCardEffect('FIELD_004', { onActivate: () => {} });

  registerCardEffect('FIELD_005', {
    onActivate: () => {},
    onEndPhase: (ctx) => {
      for (const pid of ctx.state.playerOrder) {
        const hasAC = getFaceUpMonsters(ctx.state, pid, (c) => getEffectiveAlignment(c) === 'AC').length > 0;
        if (!hasAC) {
          inflictDamage(ctx, pid, 300, 'Rừng Thiêng Nước Độc');
        }
      }
    },
  });

  registerCardEffect('FIELD_006', { onActivate: () => {} });

  // --- TRAPS (TRAP_001 - TRAP_012) ---
  // TRAP_001 Trận Cọc Bạch Đằng
  registerCardEffect('TRAP_001', {
    canActivate: (state, { playerId }) => {
      if (state.lastActionWindow?.kind !== 'ATTACK' || state.lastActionWindow.triggerPlayerId === playerId) {
        return 'Chỉ kích hoạt khi đối thủ tuyên bố tấn công.';
      }
      return null;
    },
    onActivate: (ctx, { playerId }) => {
      const oppId = getOpponentId(ctx.state, playerId);
      for (const m of getAllMonstersOnSide(ctx.state, oppId)) {
        if (m.position === 'FACE_UP_ATK' && computeEffectiveStats(ctx.state, m.instanceId).atk >= 1500) {
          destroyCard(ctx, m.instanceId, 'EFFECT', playerId);
        }
      }
    },
  });

  // TRAP_002 Hầm Chông Rừng Sâu
  registerCardEffect('TRAP_002', {
    canActivate: (state, { playerId }) => {
      const w = state.lastActionWindow;
      if (!w || (w.kind !== 'SUMMON' && w.kind !== 'SPECIAL_SUMMON') || w.triggerPlayerId === playerId) {
        return 'Chỉ kích hoạt khi đối thủ vừa triệu hồi.';
      }
      const summonedId = w.relatedInstanceIds[0];
      if (!summonedId || computeEffectiveStats(state, summonedId).atk < 1500) {
        return 'Nhân vật vừa triệu hồi phải có ATK >= 1500.';
      }
      return null;
    },
    onActivate: (ctx, { playerId }) => {
      const targetId = ctx.state.lastActionWindow?.relatedInstanceIds[0];
      if (targetId) destroyCard(ctx, targetId, 'EFFECT', playerId);
    },
  });

  // TRAP_003 Bùa Trấn Yểm
  registerCardEffect('TRAP_003', {
    canActivate: (state, { playerId, source }) => {
      if (source.position === 'FACE_UP') return 'Bùa Trấn Yểm đã được kích hoạt trên sân.';
      const oppId = getOpponentId(state, playerId);
      if (getAllMonstersOnSide(state, oppId).length === 0) return 'Đối thủ không có Nhân vật.';
      return null;
    },
    onActivate: (ctx, { playerId, targetInstanceIds }) => {
      const oppId = getOpponentId(ctx.state, playerId);
      const t = pick(getAllMonstersOnSide(ctx.state, oppId), targetInstanceIds);
      if (t) {
        t.cannotAttackTurns = 999;
        t.cannotChangePosition = true;
        negateEffect(ctx, t.instanceId);
      }
    },
  });

  // TRAP_004 Vườn Không Nhà Trống
  registerCardEffect('TRAP_004', {
    canActivate: (state, { playerId }) => {
      if (!state.battleContext || state.activePlayerId === playerId || state.battleContext.targetInstanceId !== null) {
        return 'Chỉ kích hoạt khi đối thủ tấn công trực tiếp.';
      }
      return null;
    },
    onActivate: (ctx) => {
      if (ctx.state.battleContext) {
        ctx.state.battleContext.attackNegated = true;
      }
      // End Battle Phase immediately
      if (ctx.state.phase === 'BATTLE') {
        ctx.state.phase = 'MAIN_2';
      }
    },
  });

  // TRAP_005 Phản Gián Kế (COUNTER)
  registerCardEffect('TRAP_005', {
    canActivate: (state, { playerId }) => {
      const p = state.players[playerId];
      if (!p || p.lp <= 1000) return 'Không đủ LP (cần > 1000 LP).';
      const hasOppChain = state.chain.some((l) => l.playerId !== playerId);
      const isOppSummon =
        (state.lastActionWindow?.kind === 'SUMMON' || state.lastActionWindow?.kind === 'SPECIAL_SUMMON') &&
        state.lastActionWindow.triggerPlayerId !== playerId;
      if (!hasOppChain && !isOppSummon) return 'Chỉ kích hoạt để vô hiệu hóa Phép/Bẫy/Triệu hồi của địch.';
      return null;
    },
    onActivate: (ctx, { playerId }) => {
      inflictDamage(ctx, playerId, 1000, 'Phản Gián Kế');
      let negatedLink = false;
      for (let i = ctx.state.chain.length - 1; i >= 0; i--) {
        const l = ctx.state.chain[i];
        if (l && l.playerId !== playerId) {
          l.negated = true;
          destroyCard(ctx, l.sourceInstanceId, 'EFFECT', playerId);
          negatedLink = true;
          break;
        }
      }
      if (!negatedLink && ctx.state.lastActionWindow?.relatedInstanceIds[0]) {
        destroyCard(ctx, ctx.state.lastActionWindow.relatedInstanceIds[0], 'EFFECT', playerId);
      }
    },
  });

  // TRAP_006 Lời Nguyền Mỵ Châu
  registerCardEffect('TRAP_006', {
    canActivate: (state, { playerId }) => {
      const opp = state.players[getOpponentId(state, playerId)];
      if (!opp || opp.hand.length === 0) return 'Đối thủ không có bài trên tay.';
      return null;
    },
    onActivate: (ctx, { playerId }) => {
      const oppId = getOpponentId(ctx.state, playerId);
      const opp = ctx.state.players[oppId];
      if (!opp) return;
      const spellId = opp.hand.find((id) => getCardDef(ctx.state.cards[id]?.cardId ?? '')?.category === 'SPELL');
      if (spellId) {
        sendToGraveyard(ctx, spellId);
      } else {
        discardRandomCards(ctx, oppId, 1);
      }
    },
  });

  // TRAP_007 Lưới Thiên La Địa Võng
  registerCardEffect('TRAP_007', {
    canActivate: (state, { playerId }) => {
      const w = state.lastActionWindow;
      if (!w || w.kind !== 'SPECIAL_SUMMON' || w.triggerPlayerId === playerId) {
        return 'Chỉ kích hoạt khi đối thủ Triệu hồi Đặc biệt.';
      }
      return null;
    },
    onActivate: (ctx) => {
      const targetId = ctx.state.lastActionWindow?.relatedInstanceIds[0];
      if (targetId && ctx.state.cards[targetId]?.zone === 'MONSTER_ZONE') {
        changePosition(ctx, targetId, 'FACE_DOWN_DEF');
        ctx.state.cards[targetId]!.cannotChangePosition = true;
        ctx.state.cards[targetId]!.cannotChangePositionTurns = 1;
      }
    },
  });

  // TRAP_008 Gậy Ông Đập Lưng Ông (COUNTER)
  registerCardEffect('TRAP_008', {
    canActivate: (state, { playerId }) => {
      const w = state.lastActionWindow;
      if (!w || w.kind !== 'EFFECT_DAMAGE' || w.triggerPlayerId === playerId) {
        return 'Chỉ kích hoạt khi đối thủ gây sát thương LP bằng hiệu ứng.';
      }
      return null;
    },
    onActivate: (ctx, { playerId }) => {
      const dmg = ctx.state.lastActionWindow?.damageAmount ?? 0;
      if (dmg > 0) {
        healLP(ctx, playerId, dmg, 'Gậy Ông Đập Lưng Ông hoàn trả');
        inflictDamage(ctx, getOpponentId(ctx.state, playerId), dmg, 'Gậy Ông Đập Lưng Ông phản sát thương', playerId);
      }
    },
  });

  // TRAP_009 Tức Nước Vỡ Bờ
  registerCardEffect('TRAP_009', {
    canActivate: (state, { playerId }) => {
      const w = state.lastActionWindow;
      if (!w || (w.kind !== 'DAMAGE' && w.kind !== 'EFFECT_DAMAGE') || (w.damageAmount ?? 0) < 1500) {
        return 'Chỉ kích hoạt khi vừa nhận >= 1500 sát thương 1 đòn.';
      }
      if (getEmptyMonsterSlot(state, playerId) === null) return 'Sân Nhân vật đã đầy.';
      return null;
    },
    onActivate: (ctx, { playerId, source, targetInstanceIds }) => {
      const p = ctx.state.players[playerId]!;
      const pool = [...p.hand, ...p.graveyard]
        .map((id) => ctx.state.cards[id])
        .filter((c): c is CardInstance => {
          if (!c) return false;
          const d = getCardDef(c.cardId);
          return Boolean(d && d.category === 'CHARACTER' && (d.level ?? 99) <= 6);
        });
      const t = pick(pool, targetInstanceIds);
      if (t && specialSummon(ctx, playerId, t.instanceId, 'FACE_UP_ATK')) {
        addModifier(ctx, t.instanceId, {
          sourceInstanceId: source.instanceId,
          atkDelta: 500,
          defDelta: 0,
          expiresAt: 'PERMANENT',
        });
      }
    },
  });

  // TRAP_010 Bóng Đêm Yêu Giới
  registerCardEffect('TRAP_010', {
    canActivate: (state, { playerId, source }) => {
      const optKey = `${source.instanceId}:TRAP10`;
      if (state.players[playerId]?.usedOncePerTurnEffects.includes(optKey)) {
        return 'Bóng Đêm Yêu Giới chỉ kích hoạt 1 lần/lượt.';
      }
      if (!state.battleContext || state.activePlayerId === playerId) {
        return 'Chỉ kích hoạt khi đối thủ tấn công.';
      }
      const hasAC = getFaceUpMonsters(state, playerId, (c) => getEffectiveAlignment(c) === 'AC').length > 0;
      if (!hasAC) return 'Cần có bài AC trên sân mình.';
      return null;
    },
    onActivate: (ctx, { playerId, source }) => {
      ctx.state.players[playerId]?.usedOncePerTurnEffects.push(`${source.instanceId}:TRAP10`);
      if (ctx.state.battleContext) {
        ctx.state.battleContext.attackNegated = true;
      }
    },
  });

  // TRAP_011 Cầu Nại Hà
  registerCardEffect('TRAP_011', {
    canActivate: (state, { playerId }) => {
      const w = state.lastActionWindow;
      if (!w || w.kind !== 'SEND_TO_GY' || w.triggerPlayerId === playerId) {
        return 'Chỉ kích hoạt khi bài địch vừa xuống Âm Phủ.';
      }
      return null;
    },
    onActivate: (ctx, { playerId }) => {
      const tid = ctx.state.lastActionWindow?.relatedInstanceIds[0];
      if (tid) banishCard(ctx, tid);
      inflictDamage(ctx, getOpponentId(ctx.state, playerId), 500, 'Cầu Nại Hà', playerId);
    },
  });

  // TRAP_012 Mưu Hèn Kế Bẩn
  registerCardEffect('TRAP_012', {
    canActivate: (state, { playerId }) => {
      const p = state.players[playerId];
      if (!p || p.lp <= 500) return 'Không đủ LP (cần > 500 LP).';
      const opp = state.players[getOpponentId(state, playerId)];
      const hasSpell = opp?.graveyard.some((id) => getCardDef(state.cards[id]?.cardId ?? '')?.category === 'SPELL');
      if (!hasSpell) return 'Âm Phủ địch không có lá Phép.';
      return null;
    },
    onActivate: (ctx, { playerId, targetInstanceIds }) => {
      inflictDamage(ctx, playerId, 500, 'Mưu Hèn Kế Bẩn');
      const opp = ctx.state.players[getOpponentId(ctx.state, playerId)];
      const me = ctx.state.players[playerId];
      if (!opp || !me) return;
      const spells = opp.graveyard
        .map((id) => ctx.state.cards[id])
        .filter((c): c is CardInstance => Boolean(c && getCardDef(c.cardId)?.category === 'SPELL'));
      const t = pick(spells, targetInstanceIds);
      if (t) {
        opp.graveyard = opp.graveyard.filter((id) => id !== t.instanceId);
        t.zone = 'HAND';
        t.controllerId = playerId;
        t.ownerId = playerId;
        t.position = 'FACE_UP';
        me.hand.push(t.instanceId);
      }
    },
  });
}
