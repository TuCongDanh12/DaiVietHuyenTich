import http from 'node:http';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import {
  initOfficialGameData,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@dvht/shared-engine';
import { AccountStore } from './accountStore.js';
import { MatchController } from './matchController.js';
import { SocketRateLimiter } from './rateLimiter.js';
import { RoomManager } from './roomManager.js';

export interface ServerInstanceOptions {
  port?: number;
  corsOrigin?: string | string[];
  inMemoryAccounts?: boolean;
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
  app.use(
    cors({
      origin: corsOrigin,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  const httpServer = http.createServer(app);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: {
      origin: corsOrigin,
      methods: ['GET', 'POST'],
    },
  });

  const accountStore = new AccountStore({ inMemory: options.inMemoryAccounts });
  const roomManager = new RoomManager();
  const matchController = new MatchController(io, roomManager, options.timings);
  const rateLimiter = new SocketRateLimiter();

  const extractBearer = (authHeader: string | undefined): string | undefined => {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return undefined;
    return authHeader.slice(7).trim();
  };

  app.get('/', (_req, res) => {
    res.json({ ok: true, service: 'dai-viet-huyen-tich-server', health: '/health' });
  });

  app.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'dai-viet-huyen-tich-server', timestamp: Date.now() });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: roomManager.listPublicRooms() });
  });

  app.post('/api/auth/register', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const result = await accountStore.register({
        username: typeof body.username === 'string' ? body.username : '',
        password: typeof body.password === 'string' ? body.password : '',
        displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
        initialDecks: body.initialDecks,
        activeDeckId: typeof body.activeDeckId === 'string' ? body.activeDeckId : null,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json({
        token: result.token,
        user: accountStore.toPublicUser(result.account),
        decks: result.account.decks,
        activeDeckId: result.account.activeDeckId,
      });
    } catch {
      res.status(500).json({ error: 'Lỗi máy chủ khi đăng ký tài khoản.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const result = await accountStore.login({
        username: typeof body.username === 'string' ? body.username : '',
        password: typeof body.password === 'string' ? body.password : '',
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({
        token: result.token,
        user: accountStore.toPublicUser(result.account),
        decks: result.account.decks,
        activeDeckId: result.account.activeDeckId,
      });
    } catch {
      res.status(500).json({ error: 'Lỗi máy chủ khi đăng nhập.' });
    }
  });

  app.get('/api/auth/me', async (req, res) => {
    const verified = accountStore.verifyToken(extractBearer(req.headers.authorization));
    if (!verified) {
      res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
      return;
    }
    const account = await accountStore.getAccount(verified.username);
    if (!account) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản trên máy chủ.', code: 'ACCOUNT_NOT_FOUND' });
      return;
    }
    res.json({
      user: accountStore.toPublicUser(account),
      decks: account.decks,
      activeDeckId: account.activeDeckId,
    });
  });

  app.put('/api/auth/profile', async (req, res) => {
    const verified = accountStore.verifyToken(extractBearer(req.headers.authorization));
    if (!verified) {
      res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawName = typeof body.displayName === 'string' ? body.displayName : '';
    const cleanName = rawName.trim().slice(0, 24);
    if (cleanName.length < 2) {
      res.status(400).json({ error: 'Tên hiển thị phải có ít nhất 2 ký tự.' });
      return;
    }

    const result = await accountStore.updateProfile(verified.username, cleanName);
    if (!result.ok) {
      // If Render ephemeral disk reset wiped the file record, still re-sign verified token with new displayName
      if (result.status === 404) {
        const nextToken = accountStore.signToken({ username: verified.username, displayName: cleanName });
        res.json({
          token: nextToken,
          user: { username: verified.username, displayName: cleanName, createdAt: verified.iat },
          ephemeral: true,
        });
        return;
      }
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      token: result.token,
      user: accountStore.toPublicUser(result.account),
    });
  });

  app.put('/api/decks', async (req, res) => {
    const verified = accountStore.verifyToken(extractBearer(req.headers.authorization));
    if (!verified) {
      res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await accountStore.saveDecks(
      verified.username,
      body.decks,
      typeof body.activeDeckId === 'string' || body.activeDeckId === null ? body.activeDeckId : undefined,
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.status === 404 ? 'ACCOUNT_NOT_FOUND' : undefined });
      return;
    }
    res.json({
      ok: true,
      decks: result.account.decks,
      activeDeckId: result.account.activeDeckId,
    });
  });

  io.on('connection', (socket) => {
    const checkRate = (): boolean => {
      if (!rateLimiter.allow(socket.id)) {
        socket.emit('room:error', { code: 'RATE_LIMIT', message: 'Thao tác quá nhanh, vui lòng chậm lại.' });
        return false;
      }
      return true;
    };

    const broadcastRooms = () => {
      io.emit('rooms:updated', roomManager.listPublicRooms());
    };

    socket.on('room:list_request', () => {
      socket.emit('rooms:updated', roomManager.listPublicRooms());
    });

    socket.on('room:create', (payload) => {
      if (!checkRate()) return;
      const auth = accountStore.verifyToken(payload.authToken);
      const effectiveName = auth?.displayName || payload.displayName;
      const { room, player } = roomManager.createRoom(
        socket.id,
        effectiveName,
        payload.sessionToken,
        auth?.username,
        payload.isPublic ?? true,
      );
      void socket.join(room.roomCode);
      socket.emit('room:joined', {
        roomCode: room.roomCode,
        playerId: player.playerId,
        sessionToken: player.sessionToken,
      });
      io.to(room.roomCode).emit('room:updated', roomManager.toPublicState(room));
      broadcastRooms();
    });

    socket.on('room:join', (payload) => {
      if (!checkRate()) return;
      const auth = accountStore.verifyToken(payload.authToken);
      const effectiveName = auth?.displayName || payload.displayName;
      const res = roomManager.joinRoom(
        socket.id,
        payload.roomCode,
        effectiveName,
        payload.sessionToken,
        auth?.username,
        payload.expectedRoomId,
      );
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
      broadcastRooms();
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

    socket.on('room:set_visibility', (payload) => {
      if (!checkRate()) return;
      const res = roomManager.setVisibility(socket.id, payload.isPublic);
      if (res.error || !res.room) {
        socket.emit('room:error', { code: 'VISIBILITY_FAILED', message: res.error ?? 'Không thể đổi chế độ phòng.' });
        return;
      }
      io.to(res.room.roomCode).emit('room:updated', roomManager.toPublicState(res.room));
      broadcastRooms();
    });

    socket.on('room:leave', () => {
      const left = roomManager.leaveBySocket(socket.id);
      if (left.room) {
        matchController.cleanupMatch(left.room.roomCode);
        io.to(left.room.roomCode).emit('room:updated', roomManager.toPublicState(left.room));
      }
      if (left.room || left.roomDeleted) {
        broadcastRooms();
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
