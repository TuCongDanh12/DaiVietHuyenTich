import http from 'node:http';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import {
  initOfficialGameData,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@dvht/shared-engine';
import { MatchController } from './matchController.js';
import { SocketRateLimiter } from './rateLimiter.js';
import { RoomManager } from './roomManager.js';

export interface ServerInstanceOptions {
  port?: number;
  corsOrigin?: string | string[];
  timings?: {
    turnTimeoutMs: number;
    maxTurnTotalMs: number;
    chainTimeoutMs: number;
    reconnectGraceMs: number;
  };
}

function parseCorsOrigin(raw: string | undefined): string | string[] {
  if (!raw || raw.trim() === '' || raw.trim() === '*') return '*';
  const list = raw
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  if (list.length === 0) return '*';
  return list.length === 1 ? list[0]! : list;
}

export function createGameServer(options: ServerInstanceOptions = {}) {
  initOfficialGameData();

  const app = express();
  const corsOrigin = options.corsOrigin ?? parseCorsOrigin(process.env.CORS_ORIGIN);
  app.use(cors({ origin: corsOrigin }));
  app.use(express.json());

  const httpServer = http.createServer(app);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: {
      origin: corsOrigin,
      methods: ['GET', 'POST'],
    },
  });

  const roomManager = new RoomManager();
  const matchController = new MatchController(io, roomManager, options.timings);
  const rateLimiter = new SocketRateLimiter();

  app.get('/', (_req, res) => {
    res.json({ ok: true, service: 'dai-viet-huyen-tich-server', health: '/health' });
  });

  app.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'dai-viet-huyen-tich-server', timestamp: Date.now() });
  });

  io.on('connection', (socket) => {
    const checkRate = (): boolean => {
      if (!rateLimiter.allow(socket.id)) {
        socket.emit('room:error', { code: 'RATE_LIMIT', message: 'Thao tác quá nhanh, vui lòng chậm lại.' });
        return false;
      }
      return true;
    };

    socket.on('room:create', (payload) => {
      if (!checkRate()) return;
      const { room, player } = roomManager.createRoom(socket.id, payload.displayName, payload.sessionToken);
      void socket.join(room.roomCode);
      socket.emit('room:joined', {
        roomCode: room.roomCode,
        playerId: player.playerId,
        sessionToken: player.sessionToken,
      });
      io.to(room.roomCode).emit('room:updated', roomManager.toPublicState(room));
    });

    socket.on('room:join', (payload) => {
      if (!checkRate()) return;
      const res = roomManager.joinRoom(socket.id, payload.roomCode, payload.displayName, payload.sessionToken);
      if (res.error || !res.room || !res.player) {
        socket.emit('room:error', { code: 'JOIN_FAILED', message: res.error ?? 'Không thể vào phòng.' });
        return;
      }
      void socket.join(res.room.roomCode);
      socket.emit('room:joined', {
        roomCode: res.room.roomCode,
        playerId: res.player.playerId,
        sessionToken: res.player.sessionToken,
      });
      io.to(res.room.roomCode).emit('room:updated', roomManager.toPublicState(res.room));
      if (res.reconnected && res.room.status === 'IN_GAME') {
        matchController.syncReconnectedPlayer(res.room, res.player.playerId, socket.id);
      }
    });

    socket.on('room:reconnect', (payload) => {
      if (!checkRate()) return;
      const res = roomManager.reconnect(socket.id, payload.roomCode, payload.sessionToken);
      if (res.error || !res.room || !res.player) {
        socket.emit('room:error', { code: 'RECONNECT_FAILED', message: res.error ?? 'Kết nối lại thất bại.' });
        return;
      }
      void socket.join(res.room.roomCode);
      socket.emit('room:joined', {
        roomCode: res.room.roomCode,
        playerId: res.player.playerId,
        sessionToken: res.player.sessionToken,
      });
      io.to(res.room.roomCode).emit('room:updated', roomManager.toPublicState(res.room));
      if (res.room.status === 'IN_GAME') {
        matchController.syncReconnectedPlayer(res.room, res.player.playerId, socket.id);
      }
    });

    socket.on('room:select_deck', (payload) => {
      if (!checkRate()) return;
      const res = roomManager.selectDeck(socket.id, payload);
      if (res.error || !res.room) {
        socket.emit('room:error', { code: 'INVALID_DECK', message: res.error ?? 'Bộ bài không hợp lệ.' });
        return;
      }
      io.to(res.room.roomCode).emit('room:updated', roomManager.toPublicState(res.room));
    });

    socket.on('room:toggle_ready', (payload) => {
      if (!checkRate()) return;
      const res = roomManager.toggleReady(socket.id, payload.ready);
      if (res.error || !res.room) {
        socket.emit('room:error', { code: 'READY_FAILED', message: res.error ?? 'Không thể sẵn sàng.' });
        return;
      }
      io.to(res.room.roomCode).emit('room:updated', roomManager.toPublicState(res.room));

      if (res.room.players.length === 2 && res.room.players.every((p) => p.ready)) {
        matchController.startMatch(res.room);
      }
    });

    socket.on('room:chat', (payload) => {
      if (!checkRate()) return;
      const found = roomManager.getBySocket(socket.id);
      if (!found) return;
      const msg = payload.message.trim().slice(0, 300);
      if (!msg) return;
      io.to(found.room.roomCode).emit('room:chat', {
        senderId: found.player.playerId,
        senderName: found.player.displayName,
        message: msg,
        timestamp: Date.now(),
      });
    });

    socket.on('room:leave', () => {
      const left = roomManager.leaveBySocket(socket.id);
      if (left.room) {
        matchController.cleanupMatch(left.room.roomCode);
        io.to(left.room.roomCode).emit('room:updated', roomManager.toPublicState(left.room));
      }
    });

    socket.on('game:action', (action) => {
      if (!checkRate()) return;
      matchController.handleAction(socket.id, action);
    });

    socket.on('game:rematch', () => {
      if (!checkRate()) return;
      matchController.handleRematchVote(socket.id);
    });

    socket.on('disconnect', () => {
      rateLimiter.clear(socket.id);
      matchController.handleDisconnect(socket.id);
    });
  });

  return { app, httpServer, io, roomManager, matchController };
}

// Start standalone if run directly
const isMainModule =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  (process.argv[1].endsWith('index.ts') || process.argv[1].endsWith('index.js'));

if (isMainModule) {
  const port = Number(process.env.PORT ?? 3001);
  const { httpServer } = createGameServer({ port });
  httpServer.listen(port, () => {
    console.log(`[Đại Việt Huyền Tích Server] running on http://localhost:${port}`);
  });
}
