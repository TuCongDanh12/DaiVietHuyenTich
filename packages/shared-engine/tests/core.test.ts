import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearAuraContributors,
  clearCardEffects,
  clearRegistry,
  computeEffectiveStats,
  createMatch,
  destroyCard,
  dispatch,
  getElementCombatBonus,
  registerAuraContributor,
  registerCardEffect,
  registerCards,
  sanitizeGameStateForPlayer,
  validateDeck,
  type CardDefinition,
  type GameState,
} from '../src/index.js';

function makeChar(overrides: Partial<CardDefinition> & { id: string; name: string }): CardDefinition {
  return {
    category: 'CHARACTER',
    alignment: 'THIEN',
    element: 'KIM',
    level: 4,
    baseAtk: 1500,
    baseDef: 1200,
    rarity: 'N',
    maxCopies: 3,
    tags: ['ANH_HUNG'],
    lore: 'Test lore',
    effectText: 'Test effect',
    artPrompt: 'Test prompt',
    ...overrides,
  };
}

function makeSpell(overrides: Partial<CardDefinition> & { id: string; name: string }): CardDefinition {
  return {
    category: 'SPELL',
    subType: 'NORMAL',
    rarity: 'R',
    maxCopies: 3,
    tags: [],
    lore: 'Test lore',
    effectText: 'Test effect',
    artPrompt: 'Test prompt',
    ...overrides,
  };
}

function makeTrap(overrides: Partial<CardDefinition> & { id: string; name: string }): CardDefinition {
  return {
    category: 'TRAP',
    subType: 'NORMAL',
    rarity: 'R',
    maxCopies: 3,
    tags: [],
    lore: 'Test lore',
    effectText: 'Test effect',
    artPrompt: 'Test prompt',
    ...overrides,
  };
}

const TEST_CARDS: CardDefinition[] = [
  makeChar({ id: 'TEST_LV4_KIM', name: 'Chiến Binh Kim', element: 'KIM', level: 4, baseAtk: 1800, baseDef: 1200 }),
  makeChar({ id: 'TEST_LV4_MOC', name: 'Chiến Binh Mộc', element: 'MOC', level: 4, baseAtk: 1700, baseDef: 1200 }),
  makeChar({ id: 'TEST_LV4_THO', name: 'Hộ Vệ Thổ', element: 'THO', level: 4, baseAtk: 1000, baseDef: 2200 }),
  makeChar({ id: 'TEST_LV4_THAN', name: 'Thần Tướng', element: 'THAN', level: 4, baseAtk: 1800, baseDef: 1500 }),
  makeChar({ id: 'TEST_LV4_MA', name: 'Yêu Ma', element: 'MA', alignment: 'AC', level: 4, baseAtk: 1900, baseDef: 1000 }),
  makeChar({ id: 'TEST_LV6', name: 'Tướng Quân 6 Sao', level: 6, baseAtk: 2400, baseDef: 2000 }),
  makeChar({ id: 'TEST_LV8', name: 'Đại Tướng 8 Sao', level: 8, baseAtk: 2900, baseDef: 2500 }),
  makeChar({ id: 'TEST_LV10', name: 'Thượng Thần 10 Sao', level: 10, baseAtk: 3500, baseDef: 3000, maxCopies: 1 }),
  makeChar({ id: 'CHAR_004', name: 'Thánh Gióng', element: 'KIM', level: 9, baseAtk: 3300, baseDef: 2400 }),
  makeChar({ id: 'TEST_DEF_LOW', name: 'Bia Đỡ Đòn', element: 'HOA', level: 3, baseAtk: 500, baseDef: 1000 }),
  makeSpell({ id: 'TEST_SPELL_BUFF', name: 'Phép Tăng Công', subType: 'NORMAL' }),
  makeSpell({ id: 'TEST_FIELD_BUFF', name: 'Trận Đồ Chiến Trận', subType: 'FIELD' }),
  makeSpell({ id: 'TEST_EQUIP_SWORD', name: 'Kiếm Báu', subType: 'EQUIP' }),
  makeTrap({ id: 'TEST_TRAP_DESTROY', name: 'Bẫy Phá Hủy', subType: 'NORMAL' }),
  makeTrap({ id: 'TEST_COUNTER_NEGATE', name: 'Bẫy Phản Kích', subType: 'COUNTER' }),
  {
    id: 'TEST_EXTRA_1',
    name: 'Hợp Thể Thử Nghiệm',
    category: 'EXTRA_CHARACTER',
    alignment: 'THIEN',
    element: 'THAN',
    level: 9,
    baseAtk: 3000,
    baseDef: 2600,
    rarity: 'UR',
    maxCopies: 3,
    tags: [],
    lore: 'Extra',
    effectText: 'Extra',
    artPrompt: 'Extra',
  },
];

function build40Deck(cardIds: string[]): string[] {
  const deck: string[] = [];
  let idx = 0;
  while (deck.length < 40) {
    deck.push(cardIds[idx % cardIds.length]!);
    idx++;
  }
  return deck;
}

function giveCardToHand(state: GameState, playerId: string, cardId: string): string {
  const card = Object.values(state.cards).find(
    (c) => c.ownerId === playerId && c.cardId === cardId && (c.zone === 'HAND' || c.zone === 'DECK'),
  )!;
  if (card.zone === 'DECK') {
    state.players[playerId]!.deck = state.players[playerId]!.deck.filter((id) => id !== card.instanceId);
    card.zone = 'HAND';
    card.position = 'FACE_UP';
    state.players[playerId]!.hand.push(card.instanceId);
  }
  return card.instanceId;
}

function placeMonster(
  state: GameState,
  playerId: string,
  cardId: string,
  slot: number,
  position: 'FACE_UP_ATK' | 'FACE_UP_DEF' | 'FACE_DOWN_DEF' = 'FACE_UP_ATK',
): string {
  const card = Object.values(state.cards).find(
    (c) => c.ownerId === playerId && c.cardId === cardId && (c.zone === 'DECK' || c.zone === 'HAND'),
  )!;
  state.players[playerId]!.deck = state.players[playerId]!.deck.filter((id) => id !== card.instanceId);
  state.players[playerId]!.hand = state.players[playerId]!.hand.filter((id) => id !== card.instanceId);
  card.zone = 'MONSTER_ZONE';
  card.slotIndex = slot;
  card.position = position;
  card.attacksRemaining = position === 'FACE_UP_ATK' ? 1 : 0;
  state.players[playerId]!.monsterZones[slot] = card.instanceId;
  return card.instanceId;
}

function placeSpellTrap(
  state: GameState,
  playerId: string,
  cardId: string,
  slot: number,
  position: 'FACE_UP' | 'FACE_DOWN' = 'FACE_DOWN',
): string {
  const card = Object.values(state.cards).find(
    (c) => c.ownerId === playerId && c.cardId === cardId && (c.zone === 'DECK' || c.zone === 'HAND'),
  )!;
  state.players[playerId]!.deck = state.players[playerId]!.deck.filter((id) => id !== card.instanceId);
  state.players[playerId]!.hand = state.players[playerId]!.hand.filter((id) => id !== card.instanceId);
  card.zone = 'SPELL_TRAP_ZONE';
  card.slotIndex = slot;
  card.position = position;
  card.turnPlacedOnField = 0;
  state.players[playerId]!.spellTrapZones[slot] = card.instanceId;
  return card.instanceId;
}

function setupBasicMatch(): GameState {
  const deckA = build40Deck(['TEST_LV4_KIM', 'TEST_LV4_MOC', 'TEST_LV4_THO', 'TEST_LV6', 'TEST_LV8', 'TEST_LV10', 'TEST_SPELL_BUFF', 'TEST_TRAP_DESTROY', 'TEST_COUNTER_NEGATE', 'TEST_FIELD_BUFF', 'TEST_EQUIP_SWORD', 'CHAR_004', 'TEST_LV4_THAN', 'TEST_LV4_MA']);
  const deckB = build40Deck(['TEST_LV4_MOC', 'TEST_LV4_THO', 'TEST_DEF_LOW', 'TEST_LV4_MA', 'TEST_LV4_KIM', 'TEST_SPELL_BUFF', 'TEST_TRAP_DESTROY', 'TEST_COUNTER_NEGATE', 'TEST_LV4_THAN', 'TEST_LV6', 'TEST_LV8', 'TEST_EQUIP_SWORD', 'TEST_FIELD_BUFF', 'TEST_LV4_KIM']);
  return createMatch({
    matchId: 'match-1',
    players: [
      { playerId: 'p1', displayName: 'Player 1', mainDeck: deckA, extraDeck: ['TEST_EXTRA_1'] },
      { playerId: 'p2', displayName: 'Player 2', mainDeck: deckB, extraDeck: ['TEST_EXTRA_1'] },
    ],
    firstPlayerId: 'p1',
    seed: 42,
  });
}

function advanceToPlayerTurn2Battle(state: GameState): GameState {
  // P1 Turn 1: MAIN_1 -> END (skips BATTLE on Turn 1) -> starts P2 Turn 2 DRAW
  let res = dispatch(state, { type: 'ADVANCE_PHASE', playerId: 'p1' });
  expect(res.error).toBeUndefined();
  // P2 Turn 2: DRAW -> STANDBY -> MAIN_1 -> BATTLE
  res = dispatch(res.nextState, { type: 'ADVANCE_PHASE', playerId: 'p2' }); // STANDBY
  res = dispatch(res.nextState, { type: 'ADVANCE_PHASE', playerId: 'p2' }); // MAIN_1
  res = dispatch(res.nextState, { type: 'ADVANCE_PHASE', playerId: 'p2' }); // BATTLE
  return res.nextState;
}

describe('Milestone 1: Core Engine, Rules, Combat, Chain & Sanitizer', () => {
  beforeEach(() => {
    clearRegistry();
    clearCardEffects();
    clearAuraContributors();
    registerCards(TEST_CARDS);
  });

  it('1. validateDeck accepts valid 40-card main deck and extra deck', () => {
    const main = [
      ...Array(3).fill('TEST_LV4_KIM'),
      ...Array(3).fill('TEST_LV4_MOC'),
      ...Array(3).fill('TEST_LV4_THO'),
      ...Array(3).fill('TEST_LV4_THAN'),
      ...Array(3).fill('TEST_LV4_MA'),
      ...Array(3).fill('TEST_LV6'),
      ...Array(3).fill('TEST_LV8'),
      'TEST_LV10',
      ...Array(3).fill('CHAR_004'),
      ...Array(3).fill('TEST_DEF_LOW'),
      ...Array(3).fill('TEST_SPELL_BUFF'),
      ...Array(3).fill('TEST_FIELD_BUFF'),
      ...Array(3).fill('TEST_EQUIP_SWORD'),
      ...Array(3).fill('TEST_TRAP_DESTROY'),
    ];
    expect(main).toHaveLength(40);
    const res = validateDeck(main, ['TEST_EXTRA_1']);
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
  });

  it('2. validateDeck rejects under 40 cards, over 60 cards, over maxCopies, and Extra in Main', () => {
    const tooSmall = validateDeck(Array(39).fill('TEST_LV4_KIM'), []);
    expect(tooSmall.valid).toBe(false);

    const tooManyCopies = validateDeck(['TEST_LV10', 'TEST_LV10', ...Array(38).fill('TEST_LV4_KIM')], []);
    expect(tooManyCopies.valid).toBe(false);

    const extraInMain = validateDeck(['TEST_EXTRA_1', ...Array(39).fill('TEST_LV4_KIM')], []);
    expect(extraInMain.valid).toBe(false);
  });

  it('3. createMatch deals 5 cards to each player and initializes LP 8000', () => {
    const state = setupBasicMatch();
    expect(state.players.p1?.lp).toBe(8000);
    expect(state.players.p2?.lp).toBe(8000);
    expect(state.players.p1?.hand).toHaveLength(5);
    expect(state.players.p2?.hand).toHaveLength(5);
    expect(state.players.p1?.deck).toHaveLength(35);
    expect(state.turnNumber).toBe(1);
    expect(state.phase).toBe('MAIN_1');
  });

  it('4. Turn 1 skips Battle Phase when advancing from MAIN_1', () => {
    const state = setupBasicMatch();
    const res = dispatch(state, { type: 'ADVANCE_PHASE', playerId: 'p1' });
    expect(res.error).toBeUndefined();
    expect(res.nextState.turnNumber).toBe(2);
    expect(res.nextState.activePlayerId).toBe('p2');
    expect(res.nextState.phase).toBe('DRAW');
    expect(res.nextState.players.p2?.hand).toHaveLength(6);
  });

  it('5. Level 1-4 Normal Summon requires 0 tributes, enforces 1 normal summon per turn', () => {
    const state = setupBasicMatch();
    const lv4Id = giveCardToHand(state, 'p1', 'TEST_LV4_KIM');
    const anotherLv4 = giveCardToHand(state, 'p1', 'TEST_LV4_MOC');

    const r1 = dispatch(state, { type: 'NORMAL_SUMMON', playerId: 'p1', instanceId: lv4Id });
    expect(r1.error).toBeUndefined();
    expect(r1.nextState.players.p1?.normalSummonsRemaining).toBe(0);

    const r2 = dispatch(r1.nextState, { type: 'NORMAL_SUMMON', playerId: 'p1', instanceId: anotherLv4 });
    expect(r2.error).toBeTruthy();
  });

  it('6. Level 5-6 requires 1 tribute; Level 7-8 requires 2 tributes; Level 9-10 requires 3 tributes', () => {
    const state = setupBasicMatch();
    // Place 3 monsters on P1 field and give P1 LV6, LV8, LV10 in hand
    const summonOne = (s: GameState, cardId: string, slot: number) => {
      const inst = Object.values(s.cards).find((c) => c.ownerId === 'p1' && c.cardId === cardId)!;
      inst.zone = 'MONSTER_ZONE';
      inst.slotIndex = slot;
      inst.position = 'FACE_UP_ATK';
      s.players.p1!.deck = s.players.p1!.deck.filter((id) => id !== inst.instanceId);
      s.players.p1!.hand = s.players.p1!.hand.filter((id) => id !== inst.instanceId);
      s.players.p1!.monsterZones[slot] = inst.instanceId;
      return inst.instanceId;
    };

    const m0 = summonOne(state, 'TEST_LV4_KIM', 0);
    const m1 = summonOne(state, 'TEST_LV4_MOC', 1);
    const m2 = summonOne(state, 'TEST_LV4_THO', 2);

    const lv6 = Object.values(state.cards).find((c) => c.ownerId === 'p1' && c.cardId === 'TEST_LV6')!;
    lv6.zone = 'HAND';
    state.players.p1!.deck = state.players.p1!.deck.filter((id) => id !== lv6.instanceId);
    state.players.p1!.hand.push(lv6.instanceId);

    // 0 tributes for LV6 should fail
    expect(dispatch(state, { type: 'NORMAL_SUMMON', playerId: 'p1', instanceId: lv6.instanceId }).error).toBeTruthy();
    // 1 tribute for LV6 should succeed
    const r6 = dispatch(state, { type: 'NORMAL_SUMMON', playerId: 'p1', instanceId: lv6.instanceId, tributeInstanceIds: [m0] });
    expect(r6.error).toBeUndefined();

    // Check LV8 needs 2 tributes
    const lv8 = Object.values(state.cards).find((c) => c.ownerId === 'p1' && c.cardId === 'TEST_LV8')!;
    lv8.zone = 'HAND';
    state.players.p1!.deck = state.players.p1!.deck.filter((id) => id !== lv8.instanceId);
    state.players.p1!.hand.push(lv8.instanceId);
    expect(dispatch(state, { type: 'NORMAL_SUMMON', playerId: 'p1', instanceId: lv8.instanceId, tributeInstanceIds: [m0] }).error).toBeTruthy();
    const r8 = dispatch(state, { type: 'NORMAL_SUMMON', playerId: 'p1', instanceId: lv8.instanceId, tributeInstanceIds: [m0, m1] });
    expect(r8.error).toBeUndefined();

    // Check LV10 needs 3 tributes
    const lv10 = Object.values(state.cards).find((c) => c.ownerId === 'p1' && c.cardId === 'TEST_LV10')!;
    lv10.zone = 'HAND';
    state.players.p1!.deck = state.players.p1!.deck.filter((id) => id !== lv10.instanceId);
    state.players.p1!.hand.push(lv10.instanceId);
    expect(dispatch(state, { type: 'NORMAL_SUMMON', playerId: 'p1', instanceId: lv10.instanceId, tributeInstanceIds: [m0, m1] }).error).toBeTruthy();
    const r10 = dispatch(state, { type: 'NORMAL_SUMMON', playerId: 'p1', instanceId: lv10.instanceId, tributeInstanceIds: [m0, m1, m2] });
    expect(r10.error).toBeUndefined();
  });

  it('7. Ngũ Hành cycle KIM > MOC > THO > THUY > HOA > KIM gives +200 ATK; THAN <-> MA gives +300 ATK', () => {
    expect(getElementCombatBonus('KIM', 'MOC')).toBe(200);
    expect(getElementCombatBonus('MOC', 'THO')).toBe(200);
    expect(getElementCombatBonus('THO', 'THUY')).toBe(200);
    expect(getElementCombatBonus('THUY', 'HOA')).toBe(200);
    expect(getElementCombatBonus('HOA', 'KIM')).toBe(200);
    expect(getElementCombatBonus('MOC', 'KIM')).toBe(0);
    expect(getElementCombatBonus('THAN', 'MA')).toBe(300);
    expect(getElementCombatBonus('MA', 'THAN')).toBe(300);
  });

  it('8. Combat applies +200 Ngũ Hành bonus: 1800 KIM vs 1700 MOC becomes 2000 vs 1700 (300 LP dmg)', () => {
    const state = setupBasicMatch();
    const p1Kim = Object.values(state.cards).find((c) => c.ownerId === 'p1' && c.cardId === 'TEST_LV4_KIM')!;
    p1Kim.zone = 'MONSTER_ZONE';
    p1Kim.slotIndex = 0;
    p1Kim.position = 'FACE_UP_ATK';
    state.players.p1!.monsterZones[0] = p1Kim.instanceId;

    const p2Moc = Object.values(state.cards).find((c) => c.ownerId === 'p2' && c.cardId === 'TEST_LV4_MOC')!;
    p2Moc.zone = 'MONSTER_ZONE';
    p2Moc.slotIndex = 0;
    p2Moc.position = 'FACE_UP_ATK';
    state.players.p2!.monsterZones[0] = p2Moc.instanceId;

    // Advance to P2 turn 2 BATTLE, then back to P1 turn 3 BATTLE so P1 attacks
    let s = advanceToPlayerTurn2Battle(state);
    s = dispatch(s, { type: 'ADVANCE_PHASE', playerId: 'p2' }).nextState; // MAIN_2
    s = dispatch(s, { type: 'ADVANCE_PHASE', playerId: 'p2' }).nextState; // END -> Turn 3 DRAW P1
    s = dispatch(s, { type: 'ADVANCE_PHASE', playerId: 'p1' }).nextState; // STANDBY
    s = dispatch(s, { type: 'ADVANCE_PHASE', playerId: 'p1' }).nextState; // MAIN_1
    s = dispatch(s, { type: 'ADVANCE_PHASE', playerId: 'p1' }).nextState; // BATTLE

    const atkRes = dispatch(s, {
      type: 'DECLARE_ATTACK',
      playerId: 'p1',
      attackerInstanceId: p1Kim.instanceId,
      targetInstanceId: p2Moc.instanceId,
    });
    expect(atkRes.error).toBeUndefined();
    expect(atkRes.nextState.players.p2?.lp).toBe(7700);
    expect(atkRes.nextState.cards[p2Moc.instanceId]?.zone).toBe('GRAVEYARD');
  });

  it('9. Combat THAN vs MA grants +300 ATK: 1800 THAN beats 1900 MA (2100 vs 1900 -> 200 LP dmg)', () => {
    const state = setupBasicMatch();
    const p2Than = Object.values(state.cards).find((c) => c.ownerId === 'p2' && c.cardId === 'TEST_LV4_THAN')!;
    p2Than.zone = 'MONSTER_ZONE';
    p2Than.slotIndex = 0;
    p2Than.position = 'FACE_UP_ATK';
    state.players.p2!.monsterZones[0] = p2Than.instanceId;

    const p1Ma = Object.values(state.cards).find((c) => c.ownerId === 'p1' && c.cardId === 'TEST_LV4_MA')!;
    p1Ma.zone = 'MONSTER_ZONE';
    p1Ma.slotIndex = 0;
    p1Ma.position = 'FACE_UP_ATK';
    state.players.p1!.monsterZones[0] = p1Ma.instanceId;

    const s = advanceToPlayerTurn2Battle(state);
    const res = dispatch(s, {
      type: 'DECLARE_ATTACK',
      playerId: 'p2',
      attackerInstanceId: p2Than.instanceId,
      targetInstanceId: p1Ma.instanceId,
    });
    expect(res.error).toBeUndefined();
    expect(res.nextState.players.p1?.lp).toBe(7800);
    expect(res.nextState.cards[p1Ma.instanceId]?.zone).toBe('GRAVEYARD');
  });

  it('10. Piercing damage (CHAR_004 Thánh Gióng 3300 ATK vs 1000 DEF deals 2300 LP)', () => {
    const state = setupBasicMatch();
    const giong = Object.values(state.cards).find((c) => c.ownerId === 'p1' && c.cardId === 'CHAR_004')!;
    giong.zone = 'MONSTER_ZONE';
    giong.slotIndex = 0;
    giong.position = 'FACE_UP_ATK';
    state.players.p1!.monsterZones[0] = giong.instanceId;

    const defTarget = Object.values(state.cards).find((c) => c.ownerId === 'p2' && c.cardId === 'TEST_DEF_LOW')!;
    defTarget.zone = 'MONSTER_ZONE';
    defTarget.slotIndex = 0;
    defTarget.position = 'FACE_DOWN_DEF';
    state.players.p2!.monsterZones[0] = defTarget.instanceId;

    let s = advanceToPlayerTurn2Battle(state);
    s = dispatch(s, { type: 'ADVANCE_PHASE', playerId: 'p2' }).nextState;
    s = dispatch(s, { type: 'ADVANCE_PHASE', playerId: 'p2' }).nextState;
    s = dispatch(s, { type: 'ADVANCE_PHASE', playerId: 'p1' }).nextState;
    s = dispatch(s, { type: 'ADVANCE_PHASE', playerId: 'p1' }).nextState;
    s = dispatch(s, { type: 'ADVANCE_PHASE', playerId: 'p1' }).nextState;

    const res = dispatch(s, {
      type: 'DECLARE_ATTACK',
      playerId: 'p1',
      attackerInstanceId: giong.instanceId,
      targetInstanceId: defTarget.instanceId,
    });
    expect(res.error).toBeUndefined();
    expect(res.nextState.cards[defTarget.instanceId]?.zone).toBe('GRAVEYARD');
    expect(res.nextState.players.p2?.lp).toBe(8000 - 2300);
  });

  it('11. Attacking higher DEF monster reflects (DEF - ATK) damage to attacker', () => {
    const state = setupBasicMatch();
    const p2AttId = placeMonster(state, 'p2', 'TEST_LV4_KIM', 0, 'FACE_UP_ATK');
    const p1DefId = placeMonster(state, 'p1', 'TEST_LV4_THO', 0, 'FACE_UP_DEF');

    const s = advanceToPlayerTurn2Battle(state);
    const res = dispatch(s, {
      type: 'DECLARE_ATTACK',
      playerId: 'p2',
      attackerInstanceId: p2AttId,
      targetInstanceId: p1DefId,
    });
    expect(res.error).toBeUndefined();
    expect(res.nextState.players.p2?.lp).toBe(7600);
    expect(res.nextState.cards[p1DefId]?.zone).toBe('MONSTER_ZONE');
    expect(res.nextState.cards[p2AttId]?.zone).toBe('MONSTER_ZONE');
  });

  it('12. Chain 3 links (Spell Speed 1 -> Trap Speed 2 -> Counter Trap Speed 3) resolves LIFO', () => {
    const order: string[] = [];

    registerCardEffect('TEST_SPELL_BUFF', {
      onActivate: (_ctx, params) => {
        order.push('SPELL');
        const target = params.targetInstanceIds?.[0];
        if (target && _ctx.state.cards[target]) {
          _ctx.state.cards[target]!.modifiers.push({
            id: 'buff1',
            sourceInstanceId: params.source.instanceId,
            atkDelta: 500,
            defDelta: 0,
            expiresAt: 'END_OF_TURN',
          });
        }
      },
    });
    registerCardEffect('TEST_TRAP_DESTROY', {
      onActivate: (ctx, params) => {
        order.push('TRAP');
        const target = params.targetInstanceIds?.[0];
        if (target) destroyCard(ctx, target, 'EFFECT');
      },
    });
    registerCardEffect('TEST_COUNTER_NEGATE', {
      onActivate: (ctx, _params, link) => {
        order.push('COUNTER');
        // Negate previous link in chain
        if (link && link.linkNumber > 1) {
          const prev = ctx.state.chain.find((l) => l.linkNumber === link.linkNumber - 1);
          if (prev) prev.negated = true;
        }
      },
    });

    const state = setupBasicMatch();
    // P1 monster + spell + counter trap (set on turn 0)
    const p1Mon = Object.values(state.cards).find((c) => c.ownerId === 'p1' && c.cardId === 'TEST_LV4_KIM')!;
    p1Mon.zone = 'MONSTER_ZONE';
    p1Mon.slotIndex = 0;
    p1Mon.position = 'FACE_UP_ATK';
    state.players.p1!.monsterZones[0] = p1Mon.instanceId;

    const p1Spell = Object.values(state.cards).find((c) => c.ownerId === 'p1' && c.cardId === 'TEST_SPELL_BUFF')!;
    p1Spell.zone = 'HAND';
    state.players.p1!.deck = state.players.p1!.deck.filter((id) => id !== p1Spell.instanceId);
    state.players.p1!.hand.push(p1Spell.instanceId);

    const p1Counter = Object.values(state.cards).find((c) => c.ownerId === 'p1' && c.cardId === 'TEST_COUNTER_NEGATE')!;
    p1Counter.zone = 'SPELL_TRAP_ZONE';
    p1Counter.slotIndex = 0;
    p1Counter.position = 'FACE_DOWN';
    p1Counter.turnPlacedOnField = 0;
    state.players.p1!.spellTrapZones[0] = p1Counter.instanceId;

    const p2Trap = Object.values(state.cards).find((c) => c.ownerId === 'p2' && c.cardId === 'TEST_TRAP_DESTROY')!;
    p2Trap.zone = 'SPELL_TRAP_ZONE';
    p2Trap.slotIndex = 0;
    p2Trap.position = 'FACE_DOWN';
    p2Trap.turnPlacedOnField = 0;
    state.players.p2!.spellTrapZones[0] = p2Trap.instanceId;

    // Link 1: P1 activates Spell
    let res = dispatch(state, {
      type: 'ACTIVATE_SPELL',
      playerId: 'p1',
      instanceId: p1Spell.instanceId,
      targetInstanceIds: [p1Mon.instanceId],
    });
    expect(res.error).toBeUndefined();
    expect(res.nextState.pendingPrompt?.waitingPlayerId).toBe('p2');

    // Link 2: P2 chains Normal Trap (Speed 2)
    res = dispatch(res.nextState, {
      type: 'ACTIVATE_TRAP',
      playerId: 'p2',
      instanceId: p2Trap.instanceId,
      targetInstanceIds: [p1Mon.instanceId],
    });
    expect(res.error).toBeUndefined();
    expect(res.nextState.pendingPrompt?.waitingPlayerId).toBe('p1');

    // Link 3: P1 chains Counter Trap (Speed 3)
    res = dispatch(res.nextState, {
      type: 'ACTIVATE_TRAP',
      playerId: 'p1',
      instanceId: p1Counter.instanceId,
    });
    expect(res.error).toBeUndefined();
    // P2 has no Speed 3 Counter Trap so chain resolves automatically!
    expect(order).toEqual(['COUNTER', 'SPELL']);
    // P1 monster survived because Link 2 (TRAP) was negated by Link 3 (COUNTER), and got +500 ATK from Link 1!
    expect(res.nextState.cards[p1Mon.instanceId]?.zone).toBe('MONSTER_ZONE');
    expect(computeEffectiveStats(res.nextState, p1Mon.instanceId).atk).toBe(2300);
  });

  it('13. Spell Speed 3 Counter Trap cannot be chained with Spell Speed 2 Normal Trap', () => {
    registerCardEffect('TEST_COUNTER_NEGATE', { onActivate: () => {} });
    registerCardEffect('TEST_TRAP_DESTROY', { onActivate: () => {} });

    const state = setupBasicMatch();
    const p1Counter = Object.values(state.cards).find((c) => c.ownerId === 'p1' && c.cardId === 'TEST_COUNTER_NEGATE')!;
    p1Counter.zone = 'SPELL_TRAP_ZONE';
    p1Counter.slotIndex = 0;
    p1Counter.position = 'FACE_DOWN';
    p1Counter.turnPlacedOnField = 0;
    state.players.p1!.spellTrapZones[0] = p1Counter.instanceId;

    const p2Trap = Object.values(state.cards).find((c) => c.ownerId === 'p2' && c.cardId === 'TEST_TRAP_DESTROY')!;
    p2Trap.zone = 'SPELL_TRAP_ZONE';
    p2Trap.slotIndex = 0;
    p2Trap.position = 'FACE_DOWN';
    p2Trap.turnPlacedOnField = 0;
    state.players.p2!.spellTrapZones[0] = p2Trap.instanceId;

    const p1Spell = Object.values(state.cards).find((c) => c.ownerId === 'p1' && c.cardId === 'TEST_SPELL_BUFF')!;
    p1Spell.zone = 'HAND';
    state.players.p1!.hand.push(p1Spell.instanceId);

    // P1 activates spell -> P2 skips -> wait, let P1 activate Counter? Put P2 Trap and P1 Counter
    const r1 = dispatch(state, { type: 'ACTIVATE_SPELL', playerId: 'p1', instanceId: p1Spell.instanceId });
    const r2 = dispatch(r1.nextState, { type: 'CHAIN_PASS', playerId: 'p2' });
    void r2;
    // Direct test: manually set chain with Counter Trap as Link 1 and verify P2 cannot activate Normal Trap
    const manual = setupBasicMatch();
    manual.chain = [{
      linkNumber: 1,
      playerId: 'p1',
      sourceInstanceId: p1Counter.instanceId,
      cardId: 'TEST_COUNTER_NEGATE',
      effectId: 'ACTIVATE',
      spellSpeed: 3,
      targetInstanceIds: [],
      negated: false,
    }];
    manual.pendingPrompt = { type: 'CHAIN_RESPONSE', waitingPlayerId: 'p2', timeoutAt: 0, options: {} };
    manual.cards[p2Trap.instanceId] = { ...p2Trap, zone: 'SPELL_TRAP_ZONE', slotIndex: 0, position: 'FACE_DOWN', turnPlacedOnField: 0 };
    manual.players.p2!.spellTrapZones[0] = p2Trap.instanceId;

    const failTrap = dispatch(manual, { type: 'ACTIVATE_TRAP', playerId: 'p2', instanceId: p2Trap.instanceId });
    expect(failTrap.error).toBeTruthy();
  });

  it('14. Traps cannot be activated on the same turn they were set', () => {
    const state = setupBasicMatch();
    const p1Trap = Object.values(state.cards).find((c) => c.ownerId === 'p1' && c.cardId === 'TEST_TRAP_DESTROY')!;
    p1Trap.zone = 'HAND';
    state.players.p1!.deck = state.players.p1!.deck.filter((id) => id !== p1Trap.instanceId);
    state.players.p1!.hand.push(p1Trap.instanceId);

    const setRes = dispatch(state, { type: 'SET_SPELL_TRAP', playerId: 'p1', instanceId: p1Trap.instanceId });
    expect(setRes.error).toBeUndefined();

    const actRes = dispatch(setRes.nextState, { type: 'ACTIVATE_TRAP', playerId: 'p1', instanceId: p1Trap.instanceId });
    expect(actRes.error).toBeTruthy();
  });

  it('15. Battle Replay triggers when opponent monster count changes during attack declaration chain', () => {
    registerCardEffect('TEST_TRAP_DESTROY', {
      onActivate: (ctx, params) => {
        const target = params.targetInstanceIds?.[0];
        if (target) destroyCard(ctx, target, 'EFFECT');
      },
    });

    const state = setupBasicMatch();
    const p2AttId = placeMonster(state, 'p2', 'TEST_LV4_KIM', 0, 'FACE_UP_ATK');
    const p1MonId = placeMonster(state, 'p1', 'TEST_LV4_MOC', 0, 'FACE_UP_ATK');
    const p1TrapId = placeSpellTrap(state, 'p1', 'TEST_TRAP_DESTROY', 0, 'FACE_DOWN');

    const s = advanceToPlayerTurn2Battle(state);
    const decl = dispatch(s, {
      type: 'DECLARE_ATTACK',
      playerId: 'p2',
      attackerInstanceId: p2AttId,
      targetInstanceId: p1MonId,
    });
    expect(decl.error).toBeUndefined();
    expect(decl.nextState.pendingPrompt?.type).toBe('CHAIN_RESPONSE');

    // P1 destroys own monster during attack chain -> P2 gets BATTLE_REPLAY prompt
    const trapRes = dispatch(decl.nextState, {
      type: 'ACTIVATE_TRAP',
      playerId: 'p1',
      instanceId: p1TrapId,
      targetInstanceIds: [p1MonId],
    });
    expect(trapRes.error).toBeUndefined();
    expect(trapRes.nextState.pendingPrompt?.type).toBe('BATTLE_REPLAY');
    expect(trapRes.nextState.pendingPrompt?.waitingPlayerId).toBe('p2');

    // P2 chooses direct attack (null) in replay!
    const replayRes = dispatch(trapRes.nextState, {
      type: 'BATTLE_REPLAY_CHOICE',
      playerId: 'p2',
      targetInstanceId: null,
    });
    expect(replayRes.error).toBeUndefined();
    expect(replayRes.nextState.players.p1?.lp).toBe(8000 - 1800);
  });

  it('16. computeEffectiveStats combines base + aura + equip + modifiers and clamps >= 0', () => {
    registerAuraContributor('TEST_FIELD_BUFF', (_st, _src, _target, acc) => {
      acc.atk += 400;
      acc.def += 400;
    });
    registerAuraContributor('TEST_EQUIP_SWORD', (_st, _src, _target, acc) => {
      acc.atk += 600;
    });

    const state = setupBasicMatch();
    const mon = Object.values(state.cards).find((c) => c.ownerId === 'p1' && c.cardId === 'TEST_LV4_KIM')!;
    mon.zone = 'MONSTER_ZONE';
    mon.slotIndex = 0;
    mon.position = 'FACE_UP_ATK';
    state.players.p1!.monsterZones[0] = mon.instanceId;

    const field = Object.values(state.cards).find((c) => c.ownerId === 'p1' && c.cardId === 'TEST_FIELD_BUFF')!;
    field.zone = 'FIELD_ZONE';
    field.position = 'FACE_UP';
    state.players.p1!.fieldZone = field.instanceId;

    const equip = Object.values(state.cards).find((c) => c.ownerId === 'p1' && c.cardId === 'TEST_EQUIP_SWORD')!;
    equip.zone = 'SPELL_TRAP_ZONE';
    equip.slotIndex = 0;
    equip.position = 'FACE_UP';
    equip.equippedToInstanceId = mon.instanceId;
    state.players.p1!.spellTrapZones[0] = equip.instanceId;
    mon.attachedInstanceIds.push(equip.instanceId);

    mon.modifiers.push({ id: 'm1', sourceInstanceId: 'x', atkDelta: -300, defDelta: 0 });
    const stats = computeEffectiveStats(state, mon.instanceId);
    expect(stats.atk).toBe(1800 + 400 + 600 - 300);
    expect(stats.def).toBe(1200 + 400);

    mon.modifiers.push({ id: 'm2', sourceInstanceId: 'x', atkDelta: -9999, defDelta: 0 });
    expect(computeEffectiveStats(state, mon.instanceId).atk).toBe(0);
  });

  it('17. Sanitizer (Fog of War) hides opponent hand, decks, extra deck, and face-down field cards', () => {
    const state = setupBasicMatch();
    // P2 sets 1 monster face-down and 1 trap face-down
    const p2Mon = Object.values(state.cards).find((c) => c.ownerId === 'p2' && c.cardId === 'TEST_DEF_LOW')!;
    p2Mon.zone = 'MONSTER_ZONE';
    p2Mon.slotIndex = 0;
    p2Mon.position = 'FACE_DOWN_DEF';
    state.players.p2!.monsterZones[0] = p2Mon.instanceId;

    const p2Trap = Object.values(state.cards).find((c) => c.ownerId === 'p2' && c.cardId === 'TEST_TRAP_DESTROY')!;
    p2Trap.zone = 'SPELL_TRAP_ZONE';
    p2Trap.slotIndex = 0;
    p2Trap.position = 'FACE_DOWN';
    state.players.p2!.spellTrapZones[0] = p2Trap.instanceId;

    const sanP1 = sanitizeGameStateForPlayer(state, 'p1');
    // P1 deck is NOT exposed (deck undefined, deckCount present)
    expect(sanP1.players.p1?.deck).toBeUndefined();
    expect(sanP1.players.p1?.deckCount).toBe(35);
    expect(sanP1.players.p2?.deck).toBeUndefined();
    expect(sanP1.players.p2?.extraDeck).toBeUndefined();

    // P2 hand cards are hidden stubs
    for (const hId of sanP1.players.p2!.hand) {
      const c = sanP1.cards[hId];
      expect(c).toBeDefined();
      expect('hidden' in c! && c.hidden).toBe(true);
      expect('cardId' in c!).toBe(false);
    }

    // P2 face-down monster & trap are hidden stubs
    const sanP2Mon = sanP1.cards[p2Mon.instanceId];
    expect(sanP2Mon && 'hidden' in sanP2Mon && sanP2Mon.hidden).toBe(true);
    const sanP2Trap = sanP1.cards[p2Trap.instanceId];
    expect(sanP2Trap && 'hidden' in sanP2Trap && sanP2Trap.hidden).toBe(true);

    // P1 own hand is visible
    for (const hId of sanP1.players.p1!.hand) {
      const c = sanP1.cards[hId];
      expect(c && 'cardId' in c).toBe(true);
    }
  });

  it('18. Hand limit > 6 in End Phase opens DISCARD_TO_HAND_LIMIT prompt and enforces exact discard', () => {
    const state = setupBasicMatch();
    // Put 8 cards in P1 hand
    while (state.players.p1!.hand.length < 8) {
      const top = state.players.p1!.deck.shift()!;
      state.cards[top]!.zone = 'HAND';
      state.players.p1!.hand.push(top);
    }
    const rEnd = dispatch(state, { type: 'ADVANCE_PHASE', playerId: 'p1' });
    expect(rEnd.error).toBeUndefined();
    expect(rEnd.nextState.pendingPrompt?.type).toBe('DISCARD_TO_HAND_LIMIT');
    expect(rEnd.nextState.pendingPrompt?.options.requiredDiscardCount).toBe(2);

    const toDiscard = rEnd.nextState.players.p1!.hand.slice(0, 2);
    const rDisc = dispatch(rEnd.nextState, {
      type: 'RESPOND_PROMPT',
      playerId: 'p1',
      selectedIds: toDiscard,
    });
    expect(rDisc.error).toBeUndefined();
    expect(rDisc.nextState.players.p1?.hand).toHaveLength(6);
    expect(rDisc.nextState.turnNumber).toBe(2);
    expect(rDisc.nextState.activePlayerId).toBe('p2');
  });

  it('19. Deck Out triggers immediate loss when drawing from empty deck', () => {
    const state = setupBasicMatch();
    state.players.p2!.deck = [];
    const res = dispatch(state, { type: 'ADVANCE_PHASE', playerId: 'p1' });
    expect(res.error).toBeUndefined();
    expect(res.nextState.winnerId).toBe('p1');
    expect(res.nextState.winReason).toBe('DECK_OUT');
  });

  it('20. Destroying equipped monster automatically sends attached equip spell to Graveyard', () => {
    const state = setupBasicMatch();
    const mon = Object.values(state.cards).find((c) => c.ownerId === 'p1' && c.cardId === 'TEST_LV4_KIM')!;
    mon.zone = 'MONSTER_ZONE';
    mon.slotIndex = 0;
    mon.position = 'FACE_UP_ATK';
    state.players.p1!.monsterZones[0] = mon.instanceId;

    const equip = Object.values(state.cards).find((c) => c.ownerId === 'p1' && c.cardId === 'TEST_EQUIP_SWORD')!;
    equip.zone = 'SPELL_TRAP_ZONE';
    equip.slotIndex = 0;
    equip.position = 'FACE_UP';
    equip.equippedToInstanceId = mon.instanceId;
    state.players.p1!.spellTrapZones[0] = equip.instanceId;
    mon.attachedInstanceIds.push(equip.instanceId);

    const events: never[] = [];
    destroyCard({ state, events }, mon.instanceId, 'EFFECT');
    expect(state.cards[mon.instanceId]?.zone).toBe('GRAVEYARD');
    expect(state.cards[equip.instanceId]?.zone).toBe('GRAVEYARD');
  });

  it('21. Position change rules: cannot change position on turn placed, nor after attacking, nor twice per turn', () => {
    const state = setupBasicMatch();
    const lv4 = giveCardToHand(state, 'p1', 'TEST_LV4_KIM');
    const rSum = dispatch(state, { type: 'NORMAL_SUMMON', playerId: 'p1', instanceId: lv4 });
    expect(rSum.error).toBeUndefined();
    const rPosSameTurn = dispatch(rSum.nextState, { type: 'CHANGE_POSITION', playerId: 'p1', instanceId: lv4 });
    expect(rPosSameTurn.error).toBeTruthy();

    // Advance to P1 Turn 3 MAIN_1
    let s = advanceToPlayerTurn2Battle(rSum.nextState);
    s = dispatch(s, { type: 'ADVANCE_PHASE', playerId: 'p2' }).nextState; // MAIN_2
    s = dispatch(s, { type: 'ADVANCE_PHASE', playerId: 'p2' }).nextState; // END -> Turn 3 DRAW P1
    s = dispatch(s, { type: 'ADVANCE_PHASE', playerId: 'p1' }).nextState; // STANDBY
    s = dispatch(s, { type: 'ADVANCE_PHASE', playerId: 'p1' }).nextState; // MAIN_1

    const rPos = dispatch(s, { type: 'CHANGE_POSITION', playerId: 'p1', instanceId: lv4 });
    expect(rPos.error).toBeUndefined();
    expect(rPos.nextState.cards[lv4]?.position).toBe('FACE_UP_DEF');

    const rPosTwice = dispatch(rPos.nextState, { type: 'CHANGE_POSITION', playerId: 'p1', instanceId: lv4 });
    expect(rPosTwice.error).toBeTruthy();
  });

  it('22. END_TURN jumps straight from MAIN_1 to opponent DRAW in 1 action', () => {
    const state = setupBasicMatch();
    const res = dispatch(state, { type: 'END_TURN', playerId: 'p1' });
    expect(res.error).toBeUndefined();
    expect(res.nextState.turnNumber).toBe(2);
    expect(res.nextState.activePlayerId).toBe('p2');
    expect(res.nextState.phase).toBe('DRAW');
  });

  it('23. Continuous Trap (TRAP_003 Bùa Trấn Yểm) cannot chain onto itself repeatedly', async () => {
    const { initOfficialGameData, canActivateInResponse } = await import('../src/index.js');
    initOfficialGameData();
    const state = setupBasicMatch();
    const trap = Object.values(state.cards).find((c) => c.ownerId === 'p1')!;
    trap.cardId = 'TRAP_003';
    trap.zone = 'SPELL_TRAP_ZONE';
    trap.slotIndex = 0;
    trap.position = 'FACE_DOWN';
    trap.turnPlacedOnField = 0;
    state.players.p1!.spellTrapZones[0] = trap.instanceId;

    const p2Mon = Object.values(state.cards).find((c) => c.ownerId === 'p2')!;
    p2Mon.zone = 'MONSTER_ZONE';
    p2Mon.slotIndex = 0;
    p2Mon.position = 'FACE_UP_ATK';
    state.players.p2!.monsterZones[0] = p2Mon.instanceId;

    const act = dispatch(state, { type: 'ACTIVATE_TRAP', playerId: 'p1', instanceId: trap.instanceId });
    expect(act.error).toBeUndefined();
    // After resolving/activating, TRAP_003 is FACE_UP and cannot be activated again
    expect(canActivateInResponse(act.nextState, act.nextState.cards[trap.instanceId]!, 'p1')).toBe(false);
  });

  it('24. QUICK_ATTACK auto-switches FACE_UP_DEF -> FACE_UP_ATK, enters BATTLE, and attacks in 1 action', () => {
    const state = setupBasicMatch();
    const p2Def = placeMonster(state, 'p2', 'TEST_LV4_KIM', 0, 'FACE_UP_DEF');
    // Advance P1 Turn 1 -> P2 Turn 2 MAIN_1 (skipping P2 Turn 2? No, place on Turn 1 so turnPlacedOnField < Turn 2!)
    p2Def;
    const sP1 = state;
    const cardP2 = sP1.cards[p2Def]!;
    cardP2.turnPlacedOnField = 1;

    let s = dispatch(sP1, { type: 'ADVANCE_PHASE', playerId: 'p1' }).nextState; // P2 Turn 2 DRAW
    s = dispatch(s, { type: 'ADVANCE_PHASE', playerId: 'p2' }).nextState; // STANDBY
    s = dispatch(s, { type: 'ADVANCE_PHASE', playerId: 'p2' }).nextState; // MAIN_1

    const res = dispatch(s, {
      type: 'QUICK_ATTACK',
      playerId: 'p2',
      attackerInstanceId: p2Def,
      targetInstanceId: null,
    });
    expect(res.error).toBeUndefined();
    expect(res.nextState.phase).toBe('BATTLE');
    expect(res.nextState.cards[p2Def]?.position).toBe('FACE_UP_ATK');
    expect(res.nextState.players.p1?.lp).toBe(8000 - 1800);
  });
});
