import { getCardDef } from '../../data/registry.js';
import type { CardInstance } from '../../types/card.js';
import type { GameState } from '../../types/gameState.js';
import {
  countFaceUpOnField,
  getEffectiveAlignment,
  getEffectiveElement,
  hasFaceUpCardId,
  isCardFaceUp,
  registerAuraContributor,
} from '../stats.js';

function isMonster(card: CardInstance): boolean {
  return card.zone === 'MONSTER_ZONE';
}

function isSpellOrTrap(card: CardInstance): boolean {
  return card.zone === 'SPELL_TRAP_ZONE' || card.zone === 'FIELD_ZONE';
}

function hasTag(card: CardInstance, tag: string): boolean {
  return getCardDef(card.cardId)?.tags.includes(tag) ?? false;
}

function getOppId(state: GameState, playerId: string): string {
  return state.playerOrder[0] === playerId ? state.playerOrder[1] : state.playerOrder[0];
}

export function registerAllAuras(): void {
  // CHAR_001 Lạc Long Quân: Miễn nhiễm Bẫy
  registerAuraContributor('CHAR_001', (_st, src, target, acc) => {
    if (src.instanceId === target.instanceId) {
      acc.immuneToTraps = true;
    }
  });

  // CHAR_002 Âu Cơ: Không thể bị phá hủy bởi hiệu ứng
  registerAuraContributor('CHAR_002', (_st, src, target, acc) => {
    if (src.instanceId === target.instanceId) {
      acc.cannotBeDestroyedByEffect = true;
    }
  });

  // CHAR_004 Thánh Gióng & CHAR_068 Voi Chín Ngà & EXTRA_003: Piercing
  registerAuraContributor('CHAR_004', (_st, src, target, acc) => {
    if (src.instanceId === target.instanceId) acc.piercing = true;
  });
  registerAuraContributor('CHAR_068', (_st, src, target, acc) => {
    if (src.instanceId === target.instanceId) acc.piercing = true;
  });
  registerAuraContributor('EXTRA_003', (_st, src, target, acc) => {
    if (src.instanceId === target.instanceId) acc.piercing = true;
  });

  // CHAR_005 Chử Đồng Tử + CHAR_006 Tiên Dung: cả hai không thể bị nhắm mục tiêu hiệu ứng
  registerAuraContributor('CHAR_005', (state, src, target, acc) => {
    if (
      (target.instanceId === src.instanceId || target.cardId === 'CHAR_006') &&
      target.controllerId === src.controllerId &&
      hasFaceUpCardId(state, src.controllerId, 'CHAR_006')
    ) {
      acc.cannotBeTargeted = true;
    }
  });

  // CHAR_008 Thần Kim Quy: Khi ở thế Thủ, toàn bộ Phép/Bẫy phe mình không thể bị phá hủy
  registerAuraContributor('CHAR_008', (_st, src, target, acc) => {
    if (src.position === 'FACE_UP_DEF' && target.controllerId === src.controllerId && isSpellOrTrap(target)) {
      acc.cannotBeDestroyedByEffect = true;
    }
  });

  // CHAR_013 Hùng Vương Thứ Nhất: ANH_HUNG và LINH_THU phe mình +400 ATK/DEF
  registerAuraContributor('CHAR_013', (_st, src, target, acc) => {
    if (
      target.controllerId === src.controllerId &&
      isMonster(target) &&
      (hasTag(target, 'ANH_HUNG') || hasTag(target, 'LINH_THU'))
    ) {
      acc.atk += 400;
      acc.def += 400;
    }
  });

  // CHAR_014 An Dương Vương: Nếu CHAR_056 ngửa trên sân địch: giảm 500 ATK
  registerAuraContributor('CHAR_014', (state, src, target, acc) => {
    if (src.instanceId === target.instanceId) {
      const oppId = getOppId(state, src.controllerId);
      if (hasFaceUpCardId(state, oppId, 'CHAR_056')) {
        acc.atk -= 500;
      }
    }
  });

  // CHAR_015 Trưng Trắc: Nếu có CHAR_016: cả hai +500 ATK và miễn nhiễm Bẫy
  registerAuraContributor('CHAR_015', (state, src, target, acc) => {
    if (
      target.controllerId === src.controllerId &&
      (target.cardId === 'CHAR_015' || target.cardId === 'CHAR_016') &&
      hasFaceUpCardId(state, src.controllerId, 'CHAR_016')
    ) {
      acc.atk += 500;
      acc.immuneToTraps = true;
    }
  });

  // CHAR_019 Triệu Quang Phục: Nếu có FIELD_003 trên sân: tấn công trực tiếp & không thể bị chọn mục tiêu tấn công
  registerAuraContributor('CHAR_019', (state, src, target, acc) => {
    if (src.instanceId === target.instanceId) {
      const hasDamDaTrach = state.playerOrder.some((pid) => {
        const fId = state.players[pid]?.fieldZone;
        if (!fId) return false;
        const fc = state.cards[fId];
        return fc && fc.cardId === 'FIELD_003' && isCardFaceUp(fc) && !fc.isNegated;
      });
      if (hasDamDaTrach) {
        acc.canDirectAttack = true;
        acc.cannotBeTargeted = true;
      }
    }
  });

  // CHAR_021 Đinh Bộ Lĩnh: +300 ATK cho mỗi Nhân vật phe mình đang trên sân
  registerAuraContributor('CHAR_021', (state, src, target, acc) => {
    if (src.instanceId === target.instanceId) {
      const count = countFaceUpOnField(state, src.controllerId, () => true);
      acc.atk += count * 300;
    }
  });

  // CHAR_024 Trần Hưng Đạo: DANH_TUONG phe mình +500 ATK
  registerAuraContributor('CHAR_024', (_st, src, target, acc) => {
    if (target.controllerId === src.controllerId && isMonster(target) && hasTag(target, 'DANH_TUONG')) {
      acc.atk += 500;
    }
  });

  // CHAR_030 Quang Trung: Trong lượt vừa triệu hồi: toàn bộ bài phe mình +600 ATK
  registerAuraContributor('CHAR_030', (state, src, target, acc) => {
    if (src.turnPlacedOnField === state.turnNumber && target.controllerId === src.controllerId && isMonster(target)) {
      acc.atk += 600;
    }
  });

  // CHAR_040 Bùi Thị Xuân: +300 ATK cho mỗi LINH_THU trên sân hoặc Âm Phủ phe mình
  registerAuraContributor('CHAR_040', (state, src, target, acc) => {
    if (src.instanceId === target.instanceId) {
      const p = state.players[src.controllerId];
      if (!p) return;
      let count = 0;
      for (const mId of p.monsterZones) {
        if (!mId) continue;
        const c = state.cards[mId];
        if (c && isCardFaceUp(c) && hasTag(c, 'LINH_THU')) count++;
      }
      for (const gId of p.graveyard) {
        const c = state.cards[gId];
        if (c && hasTag(c, 'LINH_THU')) count++;
      }
      acc.atk += count * 300;
    }
  });

  // CHAR_049 Chị Hằng: Nếu có CHAR_048: bảo vệ Phép/Bẫy phe mình
  registerAuraContributor('CHAR_049', (state, src, target, acc) => {
    if (
      target.controllerId === src.controllerId &&
      isSpellOrTrap(target) &&
      hasFaceUpCardId(state, src.controllerId, 'CHAR_048')
    ) {
      acc.cannotBeDestroyedByEffect = true;
    }
  });

  // CHAR_058 Kiều Nguyệt Nga: Nếu có CHAR_057: cả hai +500 DEF
  registerAuraContributor('CHAR_058', (state, src, target, acc) => {
    if (
      target.controllerId === src.controllerId &&
      (target.cardId === 'CHAR_057' || target.cardId === 'CHAR_058') &&
      hasFaceUpCardId(state, src.controllerId, 'CHAR_057')
    ) {
      acc.def += 500;
    }
  });

  // CHAR_060 Từ Hải: Miễn nhiễm bài Bẫy
  registerAuraContributor('CHAR_060', (_st, src, target, acc) => {
    if (src.instanceId === target.instanceId) {
      acc.immuneToTraps = true;
    }
  });

  // CHAR_061 Chí Phèo: Nếu có CHAR_062: nhận +400 ATK
  registerAuraContributor('CHAR_061', (state, src, target, acc) => {
    if (src.instanceId === target.instanceId && hasFaceUpCardId(state, src.controllerId, 'CHAR_062')) {
      acc.atk += 400;
    }
  });

  // CHAR_065 Chị Dậu: Nếu LP bạn thấp hơn địch >= 2000: nhận +1400 ATK
  registerAuraContributor('CHAR_065', (state, src, target, acc) => {
    if (src.instanceId === target.instanceId) {
      const me = state.players[src.controllerId];
      const opp = state.players[getOppId(state, src.controllerId)];
      if (me && opp && opp.lp - me.lp >= 2000) {
        acc.atk += 1400;
      }
    }
  });

  // CHAR_070 Ngựa Chín Hồng Mao: Nếu đối thủ chỉ có bài ở thế Thủ, có thể tấn công trực tiếp
  registerAuraContributor('CHAR_070', (state, src, target, acc) => {
    if (src.instanceId === target.instanceId) {
      const opp = state.players[getOppId(state, src.controllerId)];
      if (!opp) return;
      const oppMonsters = opp.monsterZones
        .map((id) => (id ? state.cards[id] : undefined))
        .filter((c): c is CardInstance => Boolean(c));
      if (oppMonsters.length > 0 && oppMonsters.every((m) => m.position === 'FACE_UP_DEF' || m.position === 'FACE_DOWN_DEF')) {
        acc.canDirectAttack = true;
      }
    }
  });

  // CHAR_085 Ông Ba Bị: mọi Nhân vật <= 3 sao của địch không thể tấn công và bị vô hiệu hóa hiệu ứng
  registerAuraContributor('CHAR_085', (_st, src, target, acc) => {
    if (target.controllerId !== src.controllerId && isMonster(target)) {
      const lv = getCardDef(target.cardId)?.level ?? 0;
      if (lv > 0 && lv <= 3) {
        acc.cannotAttack = true;
        acc.isNegated = true;
      }
    }
  });

  // CHAR_092 Mẹ Cám: bài THIEN <= 4 sao giảm 400 ATK
  registerAuraContributor('CHAR_092', (_st, _src, target, acc) => {
    if (isMonster(target)) {
      const lv = getCardDef(target.cardId)?.level ?? 0;
      if (lv > 0 && lv <= 4 && getEffectiveAlignment(target) === 'THIEN') {
        acc.atk -= 400;
      }
    }
  });

  // CHAR_094 Bá Kiến: Tăng +500 ATK cho bài AC và CHAR_061 phe mình
  registerAuraContributor('CHAR_094', (_st, src, target, acc) => {
    if (
      target.controllerId === src.controllerId &&
      isMonster(target) &&
      (getEffectiveAlignment(target) === 'AC' || target.cardId === 'CHAR_061')
    ) {
      acc.atk += 500;
    }
  });

  // CHAR_099 Tú Bà: mọi bài bị cướp kiểm soát bởi phe mình nhận +400 ATK và miễn nhiễm Bẫy địch
  registerAuraContributor('CHAR_099', (_st, src, target, acc) => {
    if (target.controllerId === src.controllerId && target.ownerId !== src.controllerId && isMonster(target)) {
      acc.atk += 400;
      acc.immuneToTraps = true;
    }
  });

  // EXTRA_001 Rồng Vàng Thăng Long: Miễn nhiễm hiệu ứng Phép địch
  registerAuraContributor('EXTRA_001', (_st, src, target, acc) => {
    if (src.instanceId === target.instanceId) {
      acc.immuneToOpponentSpells = true;
    }
  });

  // EXTRA_002 Hợp Thể Lạc Hồng: Không thể bị chọn mục tiêu bởi hiệu ứng địch
  registerAuraContributor('EXTRA_002', (_st, src, target, acc) => {
    if (src.instanceId === target.instanceId) {
      acc.cannotBeTargeted = true;
    }
  });

  // --- EQUIPS ---
  registerAuraContributor('EQUIP_001', (_st, src, target, acc) => {
    if (src.equippedToInstanceId === target.instanceId) {
      acc.atk += target.cardId === 'CHAR_014' ? 1000 : 700;
      if (target.cardId === 'CHAR_014') {
        acc.atk += 800; // CHAR_014 Khi gắn EQUIP_001: +800 ATK
      }
    }
  });

  registerAuraContributor('EQUIP_002', (_st, src, target, acc) => {
    if (src.equippedToInstanceId === target.instanceId) {
      acc.atk += 800;
      if (target.cardId === 'CHAR_029') {
        acc.atk += 1000; // CHAR_029 Lê Lợi +1000 ATK & miễn nhiễm hiệu ứng địch
        acc.cannotBeTargeted = true;
        acc.cannotBeDestroyedByEffect = true;
      }
    }
  });

  registerAuraContributor('EQUIP_003', (_st, src, target, acc) => {
    if (src.equippedToInstanceId === target.instanceId) {
      acc.atk += 600;
    }
  });

  registerAuraContributor('EQUIP_004', (_st, src, target, acc) => {
    if (src.equippedToInstanceId === target.instanceId) {
      acc.def += 300;
    }
  });

  registerAuraContributor('EQUIP_006', (_st, src, target, acc) => {
    if (src.equippedToInstanceId === target.instanceId) {
      acc.def += 1000;
    }
  });

  registerAuraContributor('EQUIP_007', (_st, src, target, acc) => {
    if (src.equippedToInstanceId === target.instanceId) {
      acc.cannotBeTargeted = true;
    }
  });

  // --- FIELD SPELLS ---
  registerAuraContributor('FIELD_001', (_st, _src, target, acc) => {
    if (!isMonster(target)) return;
    const el = getEffectiveElement(target);
    if (el === 'THO' || el === 'MOC') {
      acc.atk += 500;
      acc.def += 500;
    } else if (el === 'THUY') {
      acc.atk -= 300;
    }
  });

  registerAuraContributor('FIELD_002', (_st, _src, target, acc) => {
    if (!isMonster(target)) return;
    if (getEffectiveElement(target) === 'THUY') {
      acc.atk += 500;
    }
  });

  registerAuraContributor('FIELD_003', (_st, _src, target, acc) => {
    if (!isMonster(target)) return;
    const lv = getCardDef(target.cardId)?.level ?? 0;
    if ((lv > 0 && lv <= 4) || target.cardId === 'CHAR_019') {
      acc.atk += 400;
      acc.def += 400;
      acc.immuneToOpponentSpells = true;
    }
  });

  registerAuraContributor('FIELD_004', (_st, _src, target, acc) => {
    if (!isMonster(target)) return;
    if (hasTag(target, 'ANH_HUNG') || getEffectiveAlignment(target) === 'THIEN') {
      acc.atk += 400;
      acc.def += 400;
    }
  });

  registerAuraContributor('FIELD_005', (_st, _src, target, acc) => {
    if (!isMonster(target)) return;
    if (getEffectiveAlignment(target) === 'AC' || getEffectiveElement(target) === 'MA') {
      acc.atk += 500;
    }
  });

  registerAuraContributor('FIELD_006', (_st, _src, target, acc) => {
    if (!isMonster(target)) return;
    if (hasTag(target, 'YEU_MA')) {
      acc.atk += 300;
    }
  });
}
