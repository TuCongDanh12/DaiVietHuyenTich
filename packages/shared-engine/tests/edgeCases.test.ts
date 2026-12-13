import { beforeEach, describe, expect, it } from 'vitest';
import {
  createMatch,
  dispatch,
  initOfficialGameData,
  STARTER_DECKS,
  type GameState,
} from '../src/index.js';

function createOfficialMatch(seed = 777): GameState {
  return createMatch({
    matchId: 'edge-case-match',
    players: [
      {
        playerId: 'p1',
        displayName: 'P1',
        mainDeck: STARTER_DECKS[0]!.mainDeck,
        extraDeck: STARTER_DECKS[0]!.extraDeck,
      },
      {
        playerId: 'p2',
        displayName: 'P2',
        mainDeck: STARTER_DECKS[2]!.mainDeck,
        extraDeck: STARTER_DECKS[2]!.extraDeck,
      },
    ],
    firstPlayerId: 'p1',
    seed,
  });
}

function moveToHand(state: GameState, playerId: string, cardId: string): string {
  const card = Object.values(state.cards).find(
    (c) => c.ownerId === playerId && c.cardId === cardId && (c.zone === 'DECK' || c.zone === 'HAND'),
  )!;
  if (card.zone === 'DECK') {
    state.players[playerId]!.deck = state.players[playerId]!.deck.filter((id) => id !== card.instanceId);
    card.zone = 'HAND';
    card.position = 'FACE_UP';
    state.players[playerId]!.hand.push(card.instanceId);
  }
  return card.instanceId;
}

describe('Milestone 6: Edge-Case Rules Verification', () => {
  beforeEach(() => {
    initOfficialGameData();
  });

  it('1. Full 5-slot Monster Zone rejects extra summons until a slot is freed by tribute', () => {
    const state = createOfficialMatch();
    // Fill all 5 slots on P1 using cards other than CHAR_025 and CHAR_026
    const fillers = state.players.p1!.deck
      .filter((id) => {
        const cid = state.cards[id]?.cardId;
        return cid !== 'CHAR_025' && cid !== 'CHAR_026';
      })
      .slice(0, 5);
    for (let i = 0; i < 5; i++) {
      const id = fillers[i]!;
      state.players.p1!.deck = state.players.p1!.deck.filter((x) => x !== id);
      state.cards[id]!.zone = 'MONSTER_ZONE';
      state.cards[id]!.slotIndex = i;
      state.cards[id]!.position = 'FACE_UP_ATK';
      state.players.p1!.monsterZones[i] = id;
    }

    const extraLv4 = moveToHand(state, 'p1', 'CHAR_026');
    const failFull = dispatch(state, { type: 'NORMAL_SUMMON', playerId: 'p1', instanceId: extraLv4 });
    expect(failFull.error).toBeTruthy();

    // Tributing 1 monster for a 6-star monster frees a slot and succeeds
    const lv6 = moveToHand(state, 'p1', 'CHAR_025');
    const tribId = state.players.p1!.monsterZones[0]!;
    const okTrib = dispatch(state, {
      type: 'NORMAL_SUMMON',
      playerId: 'p1',
      instanceId: lv6,
      tributeInstanceIds: [tribId],
    });
    expect(okTrib.error).toBeUndefined();
    expect(okTrib.nextState.cards[lv6]?.zone).toBe('MONSTER_ZONE');
    expect(okTrib.nextState.cards[tribId]?.zone).toBe('GRAVEYARD');
  });

  it('2. Locked Monster Slot (Ma Xó CHAR_083) blocks summoning into locked slot until turn expires', () => {
    const state = createOfficialMatch();
    // Lock P1 slot 0 until turn 2
    state.players.p1!.lockedMonsterSlots[0] = 2;

    const lv4 = moveToHand(state, 'p1', 'CHAR_026');
    const res = dispatch(state, {
      type: 'NORMAL_SUMMON',
      playerId: 'p1',
      instanceId: lv4,
      slotIndex: 0,
    });
    expect(res.error).toBeUndefined();
    // Engine automatically placed it in slot 1 instead of locked slot 0!
    expect(res.nextState.cards[lv4]?.slotIndex).toBe(1);
    expect(res.nextState.players.p1?.monsterZones[0]).toBeNull();

    // If all other 4 slots are occupied and slot 0 is locked, summoning fails
    for (let i = 2; i < 5; i++) {
      const id = res.nextState.players.p1!.deck.shift()!;
      res.nextState.cards[id]!.zone = 'MONSTER_ZONE';
      res.nextState.cards[id]!.slotIndex = i;
      res.nextState.players.p1!.monsterZones[i] = id;
    }
    res.nextState.players.p1!.normalSummonsRemaining = 1;
    const another = moveToHand(res.nextState, 'p1', 'CHAR_027');
    const failLocked = dispatch(res.nextState, {
      type: 'NORMAL_SUMMON',
      playerId: 'p1',
      instanceId: another,
    });
    expect(failLocked.error).toBeTruthy();
  });

  it('3. Stolen monster control (Hồ Tinh CHAR_077) returns to original owner at End Phase', () => {
    const state = createOfficialMatch();
    // Give P1 a <= 2400 ATK monster on field
    const p1Mon = moveToHand(state, 'p1', 'CHAR_026');
    const rSum = dispatch(state, { type: 'NORMAL_SUMMON', playerId: 'p1', instanceId: p1Mon });
    expect(rSum.error).toBeUndefined();

    // Advance to P2 Turn 2 MAIN_1
    let s = dispatch(rSum.nextState, { type: 'ADVANCE_PHASE', playerId: 'p1' }).nextState;
    s = dispatch(s, { type: 'ADVANCE_PHASE', playerId: 'p2' }).nextState; // STANDBY
    s = dispatch(s, { type: 'ADVANCE_PHASE', playerId: 'p2' }).nextState; // MAIN_1

    // Place Hồ Tinh CHAR_077 on P2 field
    const hoTinh = Object.values(s.cards).find((c) => c.ownerId === 'p2' && c.cardId === 'CHAR_077')!;
    s.players.p2!.deck = s.players.p2!.deck.filter((id) => id !== hoTinh.instanceId);
    s.players.p2!.hand = s.players.p2!.hand.filter((id) => id !== hoTinh.instanceId);
    hoTinh.zone = 'MONSTER_ZONE';
    hoTinh.slotIndex = 0;
    hoTinh.position = 'FACE_UP_ATK';
    s.players.p2!.monsterZones[0] = hoTinh.instanceId;

    // P2 activates Hồ Tinh to steal P1's CHAR_026
    const rSteal = dispatch(s, {
      type: 'ACTIVATE_EFFECT',
      playerId: 'p2',
      instanceId: hoTinh.instanceId,
      targetInstanceIds: [p1Mon],
    });
    expect(rSteal.error).toBeUndefined();
    expect(rSteal.nextState.cards[p1Mon]?.controllerId).toBe('p2');

    // Advance P2 through BATTLE -> MAIN_2 -> END -> returns stolen card to P1!
    let e = dispatch(rSteal.nextState, { type: 'ADVANCE_PHASE', playerId: 'p2' }).nextState; // BATTLE
    e = dispatch(e, { type: 'ADVANCE_PHASE', playerId: 'p2' }).nextState; // MAIN_2
    e = dispatch(e, { type: 'ADVANCE_PHASE', playerId: 'p2' }).nextState; // END -> Turn 3 DRAW P1

    expect(e.cards[p1Mon]?.controllerId).toBe('p1');
    expect(e.cards[p1Mon]?.zone).toBe('MONSTER_ZONE');
  });

  it('4. Trần Hưng Đạo (CHAR_024) protects DANH_TUONG from control steal', () => {
    const state = createOfficialMatch();
    // Place Trần Hưng Đạo & Trần Quốc Toản on P1 field
    const thd = Object.values(state.cards).find((c) => c.ownerId === 'p1' && c.cardId === 'CHAR_024')!;
    const tqt = Object.values(state.cards).find((c) => c.ownerId === 'p1' && c.cardId === 'CHAR_026')!;
    state.players.p1!.deck = state.players.p1!.deck.filter((id) => id !== thd.instanceId && id !== tqt.instanceId);
    thd.zone = 'MONSTER_ZONE';
    thd.slotIndex = 0;
    thd.position = 'FACE_UP_ATK';
    tqt.zone = 'MONSTER_ZONE';
    tqt.slotIndex = 1;
    tqt.position = 'FACE_UP_ATK';
    state.players.p1!.monsterZones[0] = thd.instanceId;
    state.players.p1!.monsterZones[1] = tqt.instanceId;

    let s = dispatch(state, { type: 'ADVANCE_PHASE', playerId: 'p1' }).nextState;
    s = dispatch(s, { type: 'ADVANCE_PHASE', playerId: 'p2' }).nextState;
    s = dispatch(s, { type: 'ADVANCE_PHASE', playerId: 'p2' }).nextState;

    const hoTinh = Object.values(s.cards).find((c) => c.ownerId === 'p2' && c.cardId === 'CHAR_077')!;
    s.players.p2!.deck = s.players.p2!.deck.filter((id) => id !== hoTinh.instanceId);
    s.players.p2!.hand = s.players.p2!.hand.filter((id) => id !== hoTinh.instanceId);
    hoTinh.zone = 'MONSTER_ZONE';
    hoTinh.slotIndex = 0;
    hoTinh.position = 'FACE_UP_ATK';
    s.players.p2!.monsterZones[0] = hoTinh.instanceId;

    const rSteal = dispatch(s, {
      type: 'ACTIVATE_EFFECT',
      playerId: 'p2',
      instanceId: hoTinh.instanceId,
      targetInstanceIds: [tqt.instanceId],
    });
    expect(rSteal.error).toBeUndefined();
    // Protected by Trần Hưng Đạo: stays under P1 control!
    expect(rSteal.nextState.cards[tqt.instanceId]?.controllerId).toBe('p1');
  });
});
