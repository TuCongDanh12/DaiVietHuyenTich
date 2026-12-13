import type { Server } from 'socket.io';
import {
  createMatch,
  dispatch,
  sanitizeGameStateForPlayer,
  type ClientToServerEvents,
  type GameAction,
  type GameState,
  type ServerToClientEvents,
  type VisualEvent,
} from '@dvht/shared-engine';
import type { RoomManager, RoomRecord } from './roomManager.js';

export const TURN_TIMEOUT_MS = 60_000;
export const MAX_TURN_TOTAL_MS = 120_000;
export const CHAIN_TIMEOUT_MS = 15_000;
export const RECONNECT_GRACE_MS = 60_000;

interface MatchSession {
  roomCode: string;
  state: GameState;
  turnStartedAt: number;
  turnTimer?: ReturnType<typeof setTimeout>;
  chainTimer?: ReturnType<typeof setTimeout>;
}

export class MatchController {
  private readonly matches = new Map<string, MatchSession>();

  constructor(
    private readonly io: Server<ClientToServerEvents, ServerToClientEvents>,
    private readonly roomManager: RoomManager,
    private readonly timings = {
      turnTimeoutMs: TURN_TIMEOUT_MS,
      maxTurnTotalMs: MAX_TURN_TOTAL_MS,
      chainTimeoutMs: CHAIN_TIMEOUT_MS,
      reconnectGraceMs: RECONNECT_GRACE_MS,
    },
  ) {}

  startMatch(room: RoomRecord): GameState | null {
    if (room.players.length !== 2) return null;
    const p1 = room.players[0]!;
    const p2 = room.players[1]!;

    const seed = (Date.now() ^ Math.floor(Math.random() * 1_000_000)) >>> 0;
    const state = createMatch({
      matchId: `m_${room.roomCode}_${Date.now()}`,
      players: [
        { playerId: p1.playerId, displayName: p1.displayName, mainDeck: p1.mainDeck, extraDeck: p1.extraDeck },
        { playerId: p2.playerId, displayName: p2.displayName, mainDeck: p2.mainDeck, extraDeck: p2.extraDeck },
      ],
      seed,
    });

    room.status = 'IN_GAME';
    room.rematchVotes.clear();

    const prevSession = this.matches.get(room.roomCode);
    if (prevSession) this.clearTimers(prevSession);

    const session: MatchSession = {
      roomCode: room.roomCode,
      state,
      turnStartedAt: Date.now(),
    };
    this.matches.set(room.roomCode, session);
    this.armTimers(room, session);

    for (const p of room.players) {
      if (p.socketId) {
        this.io.to(p.socketId).emit('game:started', {
          initialState: sanitizeGameStateForPlayer(state, p.playerId),
          coinWinnerId: state.firstPlayerId,
        });
      }
    }
    this.io.to(room.roomCode).emit('room:updated', this.roomManager.toPublicState(room));
    this.io.emit('rooms:updated', this.roomManager.listPublicRooms());
    return state;
  }

  getMatchState(roomCode: string): GameState | undefined {
    return this.matches.get(roomCode.toUpperCase())?.state;
  }

  handleAction(socketId: string, rawAction: GameAction): void {
    const found = this.roomManager.getBySocket(socketId);
    if (!found) return;
    const { room, player } = found;
    const session = this.matches.get(room.roomCode);
    if (!session) {
      this.io.to(socketId).emit('game:action_rejected', { reason: 'Trận đấu chưa bắt đầu.' });
      return;
    }

    // Authoritative override: never trust client-supplied playerId
    const action: GameAction = { ...rawAction, playerId: player.playerId };
    const prevTurn = session.state.turnNumber;
    const result = dispatch(session.state, action);
    if (result.error) {
      this.io.to(socketId).emit('game:action_rejected', { reason: result.error });
      return;
    }

    session.state = result.nextState;
    if (session.state.turnNumber !== prevTurn) {
      session.turnStartedAt = Date.now();
    }

    this.afterStateTransition(room, session, result.events);
  }

  handleDisconnect(socketId: string): void {
    const info = this.roomManager.markDisconnected(socketId);
    if (!info) return;
    const { room, player } = info;
    const session = this.matches.get(room.roomCode);

    if (room.status === 'WAITING') {
      // In lobby, give short reconnect or remove if empty
      const remaining = room.players.filter((p) => p.connected);
      if (remaining.length === 0) {
        this.roomManager.deleteRoom(room.roomCode);
        this.io.emit('rooms:updated', this.roomManager.listPublicRooms());
        return;
      }
      this.io.to(room.roomCode).emit('room:updated', this.roomManager.toPublicState(room));
      this.io.emit('rooms:updated', this.roomManager.listPublicRooms());
      return;
    }

    if (room.status === 'IN_GAME' && session && !session.state.winnerId) {
      const deadline = Date.now() + this.timings.reconnectGraceMs;
      player.reconnectDeadline = deadline;
      this.io.to(room.roomCode).emit('game:opponent_status', {
        connected: false,
        reconnectDeadline: deadline,
      });

      player.disconnectTimer = setTimeout(() => {
        const curSession = this.matches.get(room.roomCode);
        if (!curSession || curSession.state.winnerId || player.connected) return;
        const winner = room.players.find((p) => p.playerId !== player.playerId);
        if (!winner) return;

        curSession.state.winnerId = winner.playerId;
        curSession.state.winReason = 'DISCONNECT';
        const events: VisualEvent[] = [
          { type: 'GAME_OVER', winnerId: winner.playerId, reason: 'DISCONNECT' },
        ];
        this.afterStateTransition(room, curSession, events);
      }, this.timings.reconnectGraceMs);
    }
  }

  syncReconnectedPlayer(room: RoomRecord, playerId: string, socketId: string): void {
    const session = this.matches.get(room.roomCode);
    if (!session) return;
    this.io.to(room.roomCode).emit('game:opponent_status', { connected: true });
    this.io.to(socketId).emit('game:state_update', {
      state: sanitizeGameStateForPlayer(session.state, playerId),
      events: [],
    });
    this.io.to(room.roomCode).emit('room:updated', this.roomManager.toPublicState(room));
    if (session.state.winnerId) {
      this.io.emit('rooms:updated', this.roomManager.listPublicRooms());
    }
  }

  handleRematchVote(socketId: string): void {
    const found = this.roomManager.getBySocket(socketId);
    if (!found) return;
    const { room, player } = found;
    if (room.status !== 'FINISHED') return;

    room.rematchVotes.add(player.playerId);
    if (room.players.length === 2 && room.rematchVotes.size >= 2) {
      this.startMatch(room);
    } else {
      this.io.to(room.roomCode).emit('room:updated', this.roomManager.toPublicState(room));
    }
  }

  cleanupMatch(roomCode: string): void {
    const session = this.matches.get(roomCode);
    if (session) {
      this.clearTimers(session);
      this.matches.delete(roomCode);
    }
  }

  private afterStateTransition(room: RoomRecord, session: MatchSession, events: VisualEvent[]): void {
    if (session.state.winnerId) {
      this.clearTimers(session);
      room.status = 'FINISHED';
      room.turnDeadline = undefined;
      room.chainDeadline = undefined;
      for (const p of room.players) p.ready = false;
    } else {
      this.armTimers(room, session);
    }

    for (const p of room.players) {
      if (p.socketId) {
        this.io.to(p.socketId).emit('game:state_update', {
          state: sanitizeGameStateForPlayer(session.state, p.playerId),
          events,
        });
      }
    }
    this.io.to(room.roomCode).emit('room:updated', this.roomManager.toPublicState(room));
    if (session.state.winnerId) {
      this.io.emit('rooms:updated', this.roomManager.listPublicRooms());
    }
  }

  private clearTimers(session: MatchSession): void {
    if (session.turnTimer) {
      clearTimeout(session.turnTimer);
      session.turnTimer = undefined;
    }
    if (session.chainTimer) {
      clearTimeout(session.chainTimer);
      session.chainTimer = undefined;
    }
  }

  private armTimers(room: RoomRecord, session: MatchSession): void {
    this.clearTimers(session);
    if (session.state.winnerId) return;

    const now = Date.now();
    if (session.state.pendingPrompt) {
      const prompt = session.state.pendingPrompt;
      room.chainDeadline = now + this.timings.chainTimeoutMs;
      prompt.timeoutAt = room.chainDeadline;

      session.chainTimer = setTimeout(() => {
        const cur = this.matches.get(room.roomCode);
        if (!cur || !cur.state.pendingPrompt || cur.state.winnerId) return;
        const p = cur.state.pendingPrompt;
        let autoAction: GameAction;

        if (p.type === 'CHAIN_RESPONSE') {
          autoAction = { type: 'CHAIN_PASS', playerId: p.waitingPlayerId };
        } else if (p.type === 'BATTLE_REPLAY') {
          autoAction = { type: 'BATTLE_REPLAY_CHOICE', playerId: p.waitingPlayerId, targetInstanceId: 'CANCEL' };
        } else if (p.type === 'DISCARD_TO_HAND_LIMIT') {
          const req = Number(p.options.requiredDiscardCount ?? 0);
          const hand = cur.state.players[p.waitingPlayerId]?.hand ?? [];
          autoAction = { type: 'RESPOND_PROMPT', playerId: p.waitingPlayerId, selectedIds: hand.slice(0, req) };
        } else {
          return;
        }

        const res = dispatch(cur.state, autoAction);
        if (!res.error) {
          cur.state = res.nextState;
          this.afterStateTransition(room, cur, res.events);
        }
      }, this.timings.chainTimeoutMs);
      return;
    }

    room.chainDeadline = undefined;
    const elapsedInTurn = now - session.turnStartedAt;
    const remainingCap = Math.max(2000, this.timings.maxTurnTotalMs - elapsedInTurn);
    const delay = Math.min(this.timings.turnTimeoutMs, remainingCap);
    room.turnDeadline = now + delay;

    session.turnTimer = setTimeout(() => {
      const cur = this.matches.get(room.roomCode);
      if (!cur || cur.state.winnerId || cur.state.pendingPrompt) return;
      const activeId = cur.state.activePlayerId;

      // Auto-advance phases to end turn on timeout
      let s = cur.state;
      const allEvents: VisualEvent[] = [];
      let safety = 0;
      while (s.activePlayerId === activeId && !s.winnerId && !s.pendingPrompt && safety < 8) {
        const res = dispatch(s, { type: 'ADVANCE_PHASE', playerId: activeId });
        if (res.error) break;
        s = res.nextState;
        allEvents.push(...res.events);
        safety++;
      }
      cur.state = s;
      if (cur.state.activePlayerId !== activeId) {
        cur.turnStartedAt = Date.now();
      }
      this.afterStateTransition(room, cur, allEvents);
    }, delay);
  }
}
