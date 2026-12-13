import {
  STARTER_DECKS,
  validateDeck,
  type PublicRoomPlayer,
  type PublicRoomState,
  type PublicRoomSummary,
} from '@dvht/shared-engine';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface RoomPlayer {
  playerId: string;
  sessionToken: string;
  socketId: string | null;
  displayName: string;
  username?: string;
  ready: boolean;
  connected: boolean;
  deckName: string;
  mainDeck: string[];
  extraDeck: string[];
  disconnectTimer?: ReturnType<typeof setTimeout>;
  reconnectDeadline?: number;
}

export interface RoomRecord {
  roomId: string;
  roomCode: string;
  hostId: string;
  isPublic: boolean;
  status: 'WAITING' | 'IN_GAME' | 'FINISHED';
  players: RoomPlayer[];
  rematchVotes: Set<string>;
  createdAt: number;
  turnDeadline?: number;
  chainDeadline?: number;
}

export class RoomManager {
  private readonly rooms = new Map<string, RoomRecord>();
  private readonly socketToRoom = new Map<string, { roomCode: string; playerId: string }>();

  generateRoomCode(): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return `R${Date.now().toString(36).toUpperCase().slice(-5)}`;
  }

  createRoom(
    socketId: string,
    displayName: string,
    sessionToken: string,
    username?: string,
    isPublic = true,
  ): { room: RoomRecord; player: RoomPlayer } {
    this.leaveBySocket(socketId);
    const roomCode = this.generateRoomCode();
    const roomId = `rm_${Math.random().toString(36).slice(2, 10)}`;
    const playerId = `p_${Math.random().toString(36).slice(2, 10)}`;
    const defaultDeck = STARTER_DECKS[0]!;
    const player: RoomPlayer = {
      playerId,
      sessionToken,
      socketId,
      displayName: displayName.trim().slice(0, 24) || 'Kỳ Thủ 1',
      username,
      ready: false,
      connected: true,
      deckName: defaultDeck.name,
      mainDeck: [...defaultDeck.mainDeck],
      extraDeck: [...defaultDeck.extraDeck],
    };

    const room: RoomRecord = {
      roomId,
      roomCode,
      hostId: playerId,
      isPublic: Boolean(isPublic),
      status: 'WAITING',
      players: [player],
      rematchVotes: new Set(),
      createdAt: Date.now(),
    };

    this.rooms.set(roomCode, room);
    this.socketToRoom.set(socketId, { roomCode, playerId });
    return { room, player };
  }

  joinRoom(
    socketId: string,
    rawCode: string,
    displayName: string,
    sessionToken: string,
    username?: string,
    expectedRoomId?: string,
  ): { room?: RoomRecord; player?: RoomPlayer; error?: string; reconnected?: boolean } {
    const roomCode = rawCode.trim().toUpperCase();
    const room = this.rooms.get(roomCode);
    if (!room) {
      return { error: 'Không tìm thấy phòng với mã này.' };
    }
    if (expectedRoomId && room.roomId !== expectedRoomId) {
      return { error: 'Mã phòng không khớp với phòng riêng tư bạn đã chọn.' };
    }

    // Check if same sessionToken is reconnecting
    const existing = room.players.find((p) => p.sessionToken === sessionToken);
    if (existing) {
      if (existing.disconnectTimer) {
        clearTimeout(existing.disconnectTimer);
        existing.disconnectTimer = undefined;
      }
      existing.reconnectDeadline = undefined;
      existing.socketId = socketId;
      existing.connected = true;
      this.socketToRoom.set(socketId, { roomCode, playerId: existing.playerId });
      return { room, player: existing, reconnected: true };
    }

    if (room.players.length >= 2) {
      return { error: 'Phòng đã đủ 2 người chơi.' };
    }
    if (room.status !== 'WAITING') {
      return { error: 'Trận đấu đã bắt đầu.' };
    }

    this.leaveBySocket(socketId);
    const playerId = `p_${Math.random().toString(36).slice(2, 10)}`;
    const defaultDeck = STARTER_DECKS[1] ?? STARTER_DECKS[0]!;
    const player: RoomPlayer = {
      playerId,
      sessionToken,
      socketId,
      displayName: displayName.trim().slice(0, 24) || 'Kỳ Thủ 2',
      username,
      ready: false,
      connected: true,
      deckName: defaultDeck.name,
      mainDeck: [...defaultDeck.mainDeck],
      extraDeck: [...defaultDeck.extraDeck],
    };

    room.players.push(player);
    this.socketToRoom.set(socketId, { roomCode, playerId });
    return { room, player };
  }

  reconnect(
    socketId: string,
    rawCode: string,
    sessionToken: string,
  ): { room?: RoomRecord; player?: RoomPlayer; error?: string } {
    const roomCode = rawCode.trim().toUpperCase();
    const room = this.rooms.get(roomCode);
    if (!room) return { error: 'Phòng không còn tồn tại.' };
    const player = room.players.find((p) => p.sessionToken === sessionToken);
    if (!player) return { error: 'Phiên kết nối không hợp lệ.' };

    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = undefined;
    }
    player.reconnectDeadline = undefined;
    player.socketId = socketId;
    player.connected = true;
    this.socketToRoom.set(socketId, { roomCode, playerId: player.playerId });
    return { room, player };
  }

  selectDeck(
    socketId: string,
    payload: { deckName: string; mainDeck: string[]; extraDeck: string[] },
  ): { room?: RoomRecord; error?: string } {
    const mapping = this.socketToRoom.get(socketId);
    if (!mapping) return { error: 'Bạn chưa ở trong phòng nào.' };
    const room = this.rooms.get(mapping.roomCode);
    if (!room) return { error: 'Phòng không tồn tại.' };
    if (room.status === 'IN_GAME') return { error: 'Không thể đổi bộ bài khi đang đấu.' };

    const validation = validateDeck(payload.mainDeck, payload.extraDeck);
    if (!validation.valid) {
      return { error: `Bộ bài không hợp lệ: ${validation.errors[0] ?? ''}` };
    }

    const player = room.players.find((p) => p.playerId === mapping.playerId);
    if (!player) return { error: 'Không tìm thấy người chơi.' };

    player.deckName = payload.deckName.trim().slice(0, 40) || 'Bộ Bài Cá Nhân';
    player.mainDeck = [...payload.mainDeck];
    player.extraDeck = [...payload.extraDeck];
    player.ready = false;
    return { room };
  }

  toggleReady(socketId: string, ready: boolean): { room?: RoomRecord; error?: string } {
    const mapping = this.socketToRoom.get(socketId);
    if (!mapping) return { error: 'Bạn chưa ở trong phòng nào.' };
    const room = this.rooms.get(mapping.roomCode);
    if (!room) return { error: 'Phòng không tồn tại.' };
    if (room.status === 'IN_GAME') return { error: 'Trận đấu đang diễn ra.' };

    const player = room.players.find((p) => p.playerId === mapping.playerId);
    if (!player) return { error: 'Không tìm thấy người chơi.' };

    if (ready) {
      const validation = validateDeck(player.mainDeck, player.extraDeck);
      if (!validation.valid) {
        return { error: `Bộ bài chưa hợp lệ: ${validation.errors[0] ?? ''}` };
      }
    }

    player.ready = ready;
    return { room };
  }

  setVisibility(socketId: string, isPublic: boolean): { room?: RoomRecord; error?: string } {
    const mapping = this.socketToRoom.get(socketId);
    if (!mapping) return { error: 'Bạn chưa ở trong phòng nào.' };
    const room = this.rooms.get(mapping.roomCode);
    if (!room) return { error: 'Phòng không tồn tại.' };
    if (room.hostId !== mapping.playerId) return { error: 'Chỉ chủ phòng mới được đổi chế độ phòng.' };
    if (room.status !== 'WAITING') return { error: 'Chỉ được đổi khi trận đấu chưa bắt đầu.' };

    room.isPublic = Boolean(isPublic);
    return { room };
  }

  listPublicRooms(): PublicRoomSummary[] {
    const list: PublicRoomSummary[] = [];
    for (const room of this.rooms.values()) {
      const host = room.players.find((p) => p.playerId === room.hostId) ?? room.players[0];
      list.push({
        roomId: room.roomId,
        roomCode: room.isPublic ? room.roomCode : undefined,
        hostName: host?.displayName ?? 'Kỳ Thủ',
        hostUsername: host?.username,
        playerCount: room.players.length,
        maxPlayers: 2,
        status: room.status,
        isPublic: room.isPublic,
        createdAt: room.createdAt,
      });
    }
    return list.sort((a, b) => {
      const statusWeight = (s: PublicRoomSummary['status']) => (s === 'WAITING' ? 0 : s === 'IN_GAME' ? 1 : 2);
      const dw = statusWeight(a.status) - statusWeight(b.status);
      if (dw !== 0) return dw;
      if (a.isPublic !== b.isPublic) return a.isPublic ? -1 : 1;
      return b.createdAt - a.createdAt;
    });
  }

  getBySocket(socketId: string): { room: RoomRecord; player: RoomPlayer } | null {
    const mapping = this.socketToRoom.get(socketId);
    if (!mapping) return null;
    const room = this.rooms.get(mapping.roomCode);
    if (!room) return null;
    const player = room.players.find((p) => p.playerId === mapping.playerId);
    if (!player) return null;
    return { room, player };
  }

  getRoom(roomCode: string): RoomRecord | undefined {
    return this.rooms.get(roomCode.toUpperCase());
  }

  leaveBySocket(socketId: string): { room?: RoomRecord; leftPlayerId?: string; roomDeleted?: boolean } {
    const mapping = this.socketToRoom.get(socketId);
    if (!mapping) return {};
    this.socketToRoom.delete(socketId);

    const room = this.rooms.get(mapping.roomCode);
    if (!room) return {};

    const idx = room.players.findIndex((p) => p.playerId === mapping.playerId);
    if (idx === -1) return {};

    const [removed] = room.players.splice(idx, 1);
    if (removed?.disconnectTimer) clearTimeout(removed.disconnectTimer);

    if (room.players.length === 0) {
      this.rooms.delete(room.roomCode);
      return { roomDeleted: true, leftPlayerId: mapping.playerId };
    }

    if (room.hostId === mapping.playerId && room.players[0]) {
      room.hostId = room.players[0].playerId;
    }
    return { room, leftPlayerId: mapping.playerId };
  }

  markDisconnected(socketId: string): { room: RoomRecord; player: RoomPlayer } | null {
    const mapping = this.socketToRoom.get(socketId);
    if (!mapping) return null;
    this.socketToRoom.delete(socketId);

    const room = this.rooms.get(mapping.roomCode);
    if (!room) return null;
    const player = room.players.find((p) => p.playerId === mapping.playerId);
    if (!player) return null;

    player.socketId = null;
    player.connected = false;
    return { room, player };
  }

  deleteRoom(roomCode: string): void {
    const room = this.rooms.get(roomCode);
    if (!room) return;
    for (const p of room.players) {
      if (p.disconnectTimer) clearTimeout(p.disconnectTimer);
      if (p.socketId) this.socketToRoom.delete(p.socketId);
    }
    this.rooms.delete(roomCode);
  }

  toPublicState(room: RoomRecord): PublicRoomState {
    const players: PublicRoomPlayer[] = room.players.map((p) => ({
      playerId: p.playerId,
      displayName: p.displayName,
      username: p.username,
      ready: p.ready,
      connected: p.connected,
      hasDeck: p.mainDeck.length >= 40,
      deckName: p.deckName,
    }));
    return {
      roomId: room.roomId,
      roomCode: room.roomCode,
      hostId: room.hostId,
      isPublic: room.isPublic,
      players,
      status: room.status,
      rematchVotes: Array.from(room.rematchVotes),
      turnDeadline: room.turnDeadline,
      chainDeadline: room.chainDeadline,
    };
  }
}
