import { afterEach, describe, expect, it } from 'vitest';
import { io as ioc, type Socket } from 'socket.io-client';
import {
  STARTER_DECKS,
  type ClientToServerEvents,
  type SanitizedGameState,
  type ServerToClientEvents,
} from '@dvht/shared-engine';
import { createGameServer } from '../src/index.js';

type ClientSock = Socket<ServerToClientEvents, ClientToServerEvents>;

function connectClient(url: string): Promise<ClientSock> {
  return new Promise((resolve, reject) => {
    const s: ClientSock = ioc(url, { transports: ['websocket'], forceNew: true });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}

function waitForEvent<K extends keyof ServerToClientEvents>(
  sock: ClientSock,
  event: K,
): Promise<Parameters<ServerToClientEvents[K]>[0]> {
  return new Promise((resolve) => {
    sock.once(event, (data: Parameters<ServerToClientEvents[K]>[0]) => resolve(data));
  });
}

describe('Milestone 3: Authoritative PvP Server', () => {
  let cleanupFns: (() => Promise<void>)[] = [];

  afterEach(async () => {
    for (const fn of cleanupFns) await fn();
    cleanupFns = [];
  });

  it('creates room, validates decks, starts match with Fog of War, handles reconnect and rematch', async () => {
    const srv = createGameServer({
      inMemoryAccounts: true,
      timings: {
        turnTimeoutMs: 60_000,
        maxTurnTotalMs: 120_000,
        chainTimeoutMs: 15_000,
        reconnectGraceMs: 5_000,
      },
    });

    await new Promise<void>((resolve) => srv.httpServer.listen(0, resolve));
    const addr = srv.httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 3001;
    const url = `http://localhost:${port}`;

    const c1 = await connectClient(url);
    const c2 = await connectClient(url);

    cleanupFns.push(async () => {
      c1.disconnect();
      c2.disconnect();
      srv.io.close();
      await new Promise<void>((res) => srv.httpServer.close(() => res()));
    });

    // 1. P1 creates room
    const p1JoinedP = waitForEvent(c1, 'room:joined');
    c1.emit('room:create', { displayName: 'Trần Hưng Đạo', sessionToken: 'tok-p1' });
    const p1Joined = await p1JoinedP;
    expect(p1Joined.roomCode).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);

    // 2. P2 joins room
    const p2JoinedP = waitForEvent(c2, 'room:joined');
    c2.emit('room:join', { roomCode: p1Joined.roomCode, displayName: 'Quang Trung', sessionToken: 'tok-p2' });
    const p2Joined = await p2JoinedP;
    expect(p2Joined.roomCode).toBe(p1Joined.roomCode);

    // 3. Invalid deck rejected
    const errP = waitForEvent(c1, 'room:error');
    c1.emit('room:select_deck', { deckName: 'Bad', mainDeck: ['CHAR_001'], extraDeck: [] });
    const err = await errP;
    expect(err.code).toBe('INVALID_DECK');

    // 4. Valid decks selected + Ready -> Match starts
    const d1 = STARTER_DECKS[0]!;
    const d2 = STARTER_DECKS[1]!;
    c1.emit('room:select_deck', { deckName: d1.name, mainDeck: d1.mainDeck, extraDeck: d1.extraDeck });
    c2.emit('room:select_deck', { deckName: d2.name, mainDeck: d2.mainDeck, extraDeck: d2.extraDeck });

    const p1StartP = waitForEvent(c1, 'game:started');
    const p2StartP = waitForEvent(c2, 'game:started');

    c1.emit('room:toggle_ready', { ready: true });
    c2.emit('room:toggle_ready', { ready: true });

    const [s1, s2] = await Promise.all([p1StartP, p2StartP]);
    const st1: SanitizedGameState = s1.initialState;
    const st2: SanitizedGameState = s2.initialState;

    // Verify Fog of War: P1 cannot see P2's hand cardIds
    for (const hId of st1.players[p2Joined.playerId]!.hand) {
      const card = st1.cards[hId];
      expect(card && 'hidden' in card && card.hidden).toBe(true);
    }
    // Verify P2 can see P2's own hand
    for (const hId of st2.players[p2Joined.playerId]!.hand) {
      const card = st2.cards[hId];
      expect(card && 'cardId' in card).toBe(true);
    }

    // 5. Reconnect test: P1 disconnects and reconnects with tok-p1
    const oppDownP = waitForEvent(c2, 'game:opponent_status');
    c1.disconnect();
    const oppDown = await oppDownP;
    expect(oppDown.connected).toBe(false);

    const c1Re = await connectClient(url);
    cleanupFns.push(async () => {
      c1Re.disconnect();
    });
    const reSyncP = waitForEvent(c1Re, 'game:state_update');
    c1Re.emit('room:reconnect', { roomCode: p1Joined.roomCode, sessionToken: 'tok-p1' });
    const reSync = await reSyncP;
    expect(reSync.state.matchId).toBe(st1.matchId);

    // 6. Surrender + Rematch
    const gameOverP = waitForEvent(c2, 'game:state_update');
    c1Re.emit('game:action', { type: 'SURRENDER', playerId: 'spoofed-id' });
    const over = await gameOverP;
    expect(over.state.winnerId).toBe(p2Joined.playerId);
    expect(over.state.winReason).toBe('SURRENDER');

    const rematchStartP1 = waitForEvent(c1Re, 'game:started');
    const rematchStartP2 = waitForEvent(c2, 'game:started');
    c1Re.emit('game:rematch');
    c2.emit('game:rematch');
    const [rm1, rm2] = await Promise.all([rematchStartP1, rematchStartP2]);
    expect(rm1.initialState.turnNumber).toBe(1);
    expect(rm2.initialState.turnNumber).toBe(1);
  });

  it('auto-resolves disconnect win after grace timeout expires', async () => {
    const srv = createGameServer({
      inMemoryAccounts: true,
      timings: {
        turnTimeoutMs: 60_000,
        maxTurnTotalMs: 120_000,
        chainTimeoutMs: 15_000,
        reconnectGraceMs: 250,
      },
    });

    await new Promise<void>((resolve) => srv.httpServer.listen(0, resolve));
    const addr = srv.httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 3002;
    const url = `http://localhost:${port}`;

    const c1 = await connectClient(url);
    const c2 = await connectClient(url);

    cleanupFns.push(async () => {
      c1.disconnect();
      c2.disconnect();
      srv.io.close();
      await new Promise<void>((res) => srv.httpServer.close(() => res()));
    });

    const p1JoinedP = waitForEvent(c1, 'room:joined');
    c1.emit('room:create', { displayName: 'Player A', sessionToken: 'dc-p1' });
    const p1Joined = await p1JoinedP;

    const p2JoinedP = waitForEvent(c2, 'room:joined');
    c2.emit('room:join', { roomCode: p1Joined.roomCode, displayName: 'Player B', sessionToken: 'dc-p2' });
    const p2Joined = await p2JoinedP;

    const s1P = waitForEvent(c1, 'game:started');
    c1.emit('room:toggle_ready', { ready: true });
    c2.emit('room:toggle_ready', { ready: true });
    await s1P;

    const winP = new Promise<SanitizedGameState>((resolve) => {
      c2.on('game:state_update', (u) => {
        if (u.state.winnerId) resolve(u.state);
      });
    });

    c1.disconnect();
    const finalState = await winP;
    expect(finalState.winnerId).toBe(p2Joined.playerId);
    expect(finalState.winReason).toBe('DISCONNECT');
  });

  it('registers, logs in, saves custom decks, and exposes verified username in PvP rooms', async () => {
    const srv = createGameServer({ inMemoryAccounts: true });
    await new Promise<void>((resolve) => srv.httpServer.listen(0, resolve));
    const addr = srv.httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 3003;
    const url = `http://localhost:${port}`;

    const c1 = await connectClient(url);
    const c2 = await connectClient(url);
    cleanupFns.push(async () => {
      c1.disconnect();
      c2.disconnect();
      srv.io.close();
      await new Promise<void>((res) => srv.httpServer.close(() => res()));
    });

    const regRes = await fetch(`${url}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'kythu_a',
        password: 'secret123',
        displayName: 'Trần Quốc Tuấn',
      }),
    });
    expect(regRes.status).toBe(201);
    const regJson = (await regRes.json()) as { token: string; user: { username: string; displayName: string } };
    expect(regJson.user.username).toBe('kythu_a');

    const sampleDeck = {
      id: 'custom_1',
      name: 'Bộ Đông A Tự Tạo',
      mainDeck: [...STARTER_DECKS[0]!.mainDeck],
      extraDeck: [...STARTER_DECKS[0]!.extraDeck],
      updatedAt: Date.now(),
    };
    const saveRes = await fetch(`${url}/api/decks`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regJson.token}`,
      },
      body: JSON.stringify({ decks: [sampleDeck], activeDeckId: 'custom_1' }),
    });
    expect(saveRes.status).toBe(200);

    const loginRes = await fetch(`${url}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'kythu_a', password: 'secret123' }),
    });
    expect(loginRes.status).toBe(200);
    const loginJson = (await loginRes.json()) as { decks: { id: string; name: string }[]; activeDeckId: string };
    expect(loginJson.decks).toHaveLength(1);
    expect(loginJson.decks[0]?.name).toBe('Bộ Đông A Tự Tạo');
    expect(loginJson.activeDeckId).toBe('custom_1');

    const reg2Res = await fetch(`${url}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'kythu_b',
        password: 'secret456',
        displayName: 'Lê Lợi',
      }),
    });
    const reg2Json = (await reg2Res.json()) as { token: string };

    const p1JoinedP = waitForEvent(c1, 'room:joined');
    c1.emit('room:create', {
      displayName: 'Ignored Name',
      sessionToken: 'auth-p1',
      authToken: regJson.token,
    });
    const p1Joined = await p1JoinedP;

    const updatedP = new Promise<{ players: { displayName: string; username?: string }[] }>((resolve) => {
      c1.on('room:updated', (r) => {
        if (r.players.length === 2) resolve(r);
      });
    });

    c2.emit('room:join', {
      roomCode: p1Joined.roomCode,
      displayName: 'Ignored B',
      sessionToken: 'auth-p2',
      authToken: reg2Json.token,
    });
    const roomPub = await updatedP;
    expect(roomPub.players[0]?.username).toBe('kythu_a');
    expect(roomPub.players[0]?.displayName).toBe('Trần Quốc Tuấn');
    expect(roomPub.players[1]?.username).toBe('kythu_b');
    expect(roomPub.players[1]?.displayName).toBe('Lê Lợi');
  });

  it('lists all public & private rooms while hiding private room codes and requiring exact code', async () => {
    const srv = createGameServer({ inMemoryAccounts: true });
    await new Promise<void>((resolve) => srv.httpServer.listen(0, resolve));
    const addr = srv.httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 3004;
    const url = `http://localhost:${port}`;

    const cPub = await connectClient(url);
    const cPriv = await connectClient(url);
    const cGuest = await connectClient(url);
    cleanupFns.push(async () => {
      cPub.disconnect();
      cPriv.disconnect();
      cGuest.disconnect();
      srv.io.close();
      await new Promise<void>((res) => srv.httpServer.close(() => res()));
    });

    const pubP = waitForEvent(cPub, 'room:joined');
    cPub.emit('room:create', { displayName: 'Chủ Công Khai', sessionToken: 'pub-1', isPublic: true });
    const pubJoined = await pubP;

    const privP = waitForEvent(cPriv, 'room:joined');
    cPriv.emit('room:create', { displayName: 'Chủ Riêng Tư', sessionToken: 'priv-1', isPublic: false });
    const privJoined = await privP;

    const listRes = await fetch(`${url}/api/rooms`);
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      rooms: {
        roomId: string;
        roomCode?: string;
        hostName: string;
        isPublic: boolean;
      }[];
    };
    expect(listJson.rooms).toHaveLength(2);
    const pubSummary = listJson.rooms.find((r) => r.isPublic);
    const privSummary = listJson.rooms.find((r) => !r.isPublic);

    expect(pubSummary?.roomCode).toBe(pubJoined.roomCode);
    expect(privSummary).toBeDefined();
    expect(privSummary?.roomCode).toBeUndefined();

    // Entering wrong code for the private room fails
    const errP = waitForEvent(cGuest, 'room:error');
    cGuest.emit('room:join', {
      roomCode: pubJoined.roomCode,
      displayName: 'Khách',
      sessionToken: 'g-1',
      expectedRoomId: privSummary!.roomId,
    });
    const err = await errP;
    expect(err.code).toBe('JOIN_FAILED');

    // Entering exact private code succeeds
    const okP = waitForEvent(cGuest, 'room:joined');
    cGuest.emit('room:join', {
      roomCode: privJoined.roomCode,
      displayName: 'Khách',
      sessionToken: 'g-1',
      expectedRoomId: privSummary!.roomId,
    });
    const okJoined = await okP;
    expect(okJoined.roomCode).toBe(privJoined.roomCode);
  });
});
