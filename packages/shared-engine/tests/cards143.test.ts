import { beforeEach, describe, expect, it } from 'vitest';
import {
  ALL_OFFICIAL_CARDS,
  chooseAiAction,
  computeEffectiveStats,
  createMatch,
  dispatch,
  getAllCardDefs,
  getCardEffect,
  initOfficialGameData,
  STARTER_DECKS,
  validateDeck,
} from '../src/index.js';

describe('Milestone 2: 143 Cards, Effect Resolver, 4 Starter Decks & AI Bot', () => {
  beforeEach(() => {
    initOfficialGameData();
  });

  it('1. Exactly 143 official cards exist with unique IDs and valid fields', () => {
    expect(ALL_OFFICIAL_CARDS).toHaveLength(143);
    expect(getAllCardDefs()).toHaveLength(143);

    const ids = new Set(ALL_OFFICIAL_CARDS.map((c) => c.id));
    expect(ids.size).toBe(143);

    for (let i = 1; i <= 100; i++) {
      expect(ids.has(`CHAR_${String(i).padStart(3, '0')}`)).toBe(true);
    }
    for (let i = 1; i <= 3; i++) {
      expect(ids.has(`EXTRA_${String(i).padStart(3, '0')}`)).toBe(true);
    }
    for (let i = 1; i <= 14; i++) {
      expect(ids.has(`SPELL_${String(i).padStart(3, '0')}`)).toBe(true);
    }
    for (let i = 1; i <= 8; i++) {
      expect(ids.has(`EQUIP_${String(i).padStart(3, '0')}`)).toBe(true);
    }
    for (let i = 1; i <= 6; i++) {
      expect(ids.has(`FIELD_${String(i).padStart(3, '0')}`)).toBe(true);
    }
    for (let i = 1; i <= 12; i++) {
      expect(ids.has(`TRAP_${String(i).padStart(3, '0')}`)).toBe(true);
    }
  });

  it('2. 100% of 143 cardIds have registered effect handlers or aura contributors', () => {
    for (const card of ALL_OFFICIAL_CARDS) {
      const hasEffect = getCardEffect(card.id) !== undefined;
      expect(hasEffect, `Missing effect handler for ${card.id} (${card.name})`).toBe(true);
    }
  });

  it('3. All 4 starter decks have 40 Main Deck cards and pass validateDeck()', () => {
    expect(STARTER_DECKS).toHaveLength(4);
    for (const deck of STARTER_DECKS) {
      expect(deck.mainDeck).toHaveLength(40);
      const res = validateDeck(deck.mainDeck, deck.extraDeck);
      expect(res.errors, `Starter deck ${deck.name} errors: ${res.errors.join(', ')}`).toEqual([]);
      expect(res.valid).toBe(true);
    }
  });

  it('4. Fusion Summon (Hợp Bích Huyền Tích): Lạc Long Quân + Âu Cơ -> Hợp Thể Lạc Hồng (EXTRA_002)', () => {
    const d1 = STARTER_DECKS[1]!;
    const d2 = STARTER_DECKS[0]!;
    const state = createMatch({
      matchId: 'fusion-test',
      players: [
        { playerId: 'p1', displayName: 'P1', mainDeck: d1.mainDeck, extraDeck: d1.extraDeck },
        { playerId: 'p2', displayName: 'P2', mainDeck: d2.mainDeck, extraDeck: d2.extraDeck },
      ],
      firstPlayerId: 'p1',
      seed: 100,
    });

    const give = (cardId: string) => {
      const c = Object.values(state.cards).find((x) => x.ownerId === 'p1' && x.cardId === cardId)!;
      state.players.p1!.deck = state.players.p1!.deck.filter((id) => id !== c.instanceId);
      if (!state.players.p1!.hand.includes(c.instanceId)) {
        c.zone = 'HAND';
        c.position = 'FACE_UP';
        state.players.p1!.hand.push(c.instanceId);
      }
      return c.instanceId;
    };

    const llqId = give('CHAR_001');
    const auCoId = give('CHAR_002');
    const spellId = give('SPELL_002');
    const extraId = state.players.p1!.extraDeck.find((id) => state.cards[id]?.cardId === 'EXTRA_002')!;

    const res = dispatch(state, {
      type: 'FUSION_SUMMON',
      playerId: 'p1',
      spellInstanceId: spellId,
      extraCardInstanceId: extraId,
      materialInstanceIds: [llqId, auCoId],
    });
    expect(res.error).toBeUndefined();
    expect(res.nextState.cards[extraId]?.zone).toBe('MONSTER_ZONE');
    expect(res.nextState.cards[llqId]?.zone).toBe('GRAVEYARD');
    expect(res.nextState.cards[auCoId]?.zone).toBe('GRAVEYARD');
    expect(computeEffectiveStats(res.nextState, extraId).atk).toBe(3800);
  });

  it('5. Kinh Thành Thăng Long (FIELD_004) boosts ANH_HUNG +400 and reduces 1 tribute for 5-6 star ANH_HUNG', () => {
    const d1 = STARTER_DECKS[0]!;
    const state = createMatch({
      matchId: 'field-test',
      players: [
        { playerId: 'p1', displayName: 'P1', mainDeck: d1.mainDeck, extraDeck: d1.extraDeck },
        { playerId: 'p2', displayName: 'P2', mainDeck: d1.mainDeck, extraDeck: d1.extraDeck },
      ],
      firstPlayerId: 'p1',
      seed: 10,
    });

    const give = (cardId: string) => {
      const c = Object.values(state.cards).find((x) => x.ownerId === 'p1' && x.cardId === cardId)!;
      state.players.p1!.deck = state.players.p1!.deck.filter((id) => id !== c.instanceId);
      if (!state.players.p1!.hand.includes(c.instanceId)) {
        c.zone = 'HAND';
        state.players.p1!.hand.push(c.instanceId);
      }
      return c.instanceId;
    };

    const fieldId = give('FIELD_004');
    const phamNguLao = give('CHAR_025'); // 6-star ANH_HUNG (actually DANH_TUONG), let's test CHAR_019 (6-star ANH_HUNG)!
    const trieuQuangPhuc = give('CHAR_019');
    void phamNguLao;

    const rField = dispatch(state, { type: 'ACTIVATE_SPELL', playerId: 'p1', instanceId: fieldId });
    expect(rField.error).toBeUndefined();

    // CHAR_019 is 6-star ANH_HUNG -> requires 0 tributes with FIELD_004!
    const rSum = dispatch(rField.nextState, { type: 'NORMAL_SUMMON', playerId: 'p1', instanceId: trieuQuangPhuc });
    expect(rSum.error).toBeUndefined();
    expect(computeEffectiveStats(rSum.nextState, trieuQuangPhuc).atk).toBe(2200 + 400);
  });

  it('6. Double tribute (Ngựa Sắt Phù Đổng CHAR_067) + Special Summon (Thánh Gióng CHAR_004)', () => {
    const d1 = STARTER_DECKS[1]!;
    const state = createMatch({
      matchId: 'giong-test',
      players: [
        { playerId: 'p1', displayName: 'P1', mainDeck: d1.mainDeck, extraDeck: d1.extraDeck },
        { playerId: 'p2', displayName: 'P2', mainDeck: d1.mainDeck, extraDeck: d1.extraDeck },
      ],
      firstPlayerId: 'p1',
      seed: 7,
    });

    const nguaSat = Object.values(state.cards).find((x) => x.ownerId === 'p1' && x.cardId === 'CHAR_067')!;
    state.players.p1!.deck = state.players.p1!.deck.filter((id) => id !== nguaSat.instanceId);
    state.players.p1!.hand = state.players.p1!.hand.filter((id) => id !== nguaSat.instanceId);
    nguaSat.zone = 'MONSTER_ZONE';
    nguaSat.slotIndex = 0;
    nguaSat.position = 'FACE_UP_ATK';
    state.players.p1!.monsterZones[0] = nguaSat.instanceId;

    const giong = Object.values(state.cards).find((x) => x.ownerId === 'p1' && x.cardId === 'CHAR_004')!;
    state.players.p1!.deck = state.players.p1!.deck.filter((id) => id !== giong.instanceId);
    giong.zone = 'HAND';
    state.players.p1!.hand.push(giong.instanceId);

    const res = dispatch(state, {
      type: 'SPECIAL_SUMMON',
      playerId: 'p1',
      instanceId: giong.instanceId,
      tributeInstanceIds: [nguaSat.instanceId],
    });
    expect(res.error).toBeUndefined();
    expect(res.nextState.cards[giong.instanceId]?.zone).toBe('MONSTER_ZONE');
    expect(res.nextState.cards[nguaSat.instanceId]?.zone).toBe('GRAVEYARD');
  });

  it('7. AI Bot plays valid turns in Solo Test Deck without errors or infinite loops', () => {
    const d1 = STARTER_DECKS[0]!;
    const d2 = STARTER_DECKS[2]!;
    let state = createMatch({
      matchId: 'ai-test',
      players: [
        { playerId: 'human', displayName: 'Human', mainDeck: d1.mainDeck, extraDeck: d1.extraDeck },
        { playerId: 'bot', displayName: 'Bot', mainDeck: d2.mainDeck, extraDeck: d2.extraDeck },
      ],
      firstPlayerId: 'bot',
      seed: 99,
    });

    // Run bot through its first turn until turn passes to human
    let steps = 0;
    while (state.activePlayerId === 'bot' && !state.winnerId && steps < 30) {
      const action = chooseAiAction(state, 'bot');
      expect(action).not.toBeNull();
      const res = dispatch(state, action!);
      expect(res.error).toBeUndefined();
      state = res.nextState;
      steps++;
    }
    expect(state.activePlayerId).toBe('human');
    expect(state.turnNumber).toBe(2);
  });
});
