import type { GameAction } from './actions.js';
import type { VisualEvent } from './events.js';
import type { SanitizedGameState } from './gameState.js';

export interface PublicRoomPlayer {
  playerId: string;
  displayName: string;
  username?: string;
  ready: boolean;
  connected: boolean;
  hasDeck: boolean;
  deckName?: string;
}

export interface PublicRoomState {
  roomId: string;
  roomCode: string;
  hostId: string;
  isPublic: boolean;
  players: PublicRoomPlayer[];
  status: 'WAITING' | 'IN_GAME' | 'FINISHED';
  rematchVotes: string[];
  turnDeadline?: number;
  chainDeadline?: number;
}

export interface PublicRoomSummary {
  roomId: string;
  roomCode?: string;
  hostName: string;
  hostUsername?: string;
  playerCount: number;
  maxPlayers: number;
  status: 'WAITING' | 'IN_GAME' | 'FINISHED';
  isPublic: boolean;
  createdAt: number;
}

export interface ClientToServerEvents {
  'room:create': (payload: {
    displayName: string;
    sessionToken: string;
    authToken?: string;
    isPublic?: boolean;
  }) => void;
  'room:join': (payload: {
    roomCode: string;
    displayName: string;
    sessionToken: string;
    authToken?: string;
    expectedRoomId?: string;
  }) => void;
  'room:reconnect': (payload: { roomCode: string; sessionToken: string }) => void;
  'room:select_deck': (payload: { deckName: string; mainDeck: string[]; extraDeck: string[] }) => void;
  'room:toggle_ready': (payload: { ready: boolean }) => void;
  'room:set_visibility': (payload: { isPublic: boolean }) => void;
  'room:list_request': () => void;
  'room:leave': () => void;
  'room:chat': (payload: { message: string }) => void;
  'game:action': (action: GameAction) => void;
  'game:rematch': () => void;
}

export interface ServerToClientEvents {
  'room:updated': (room: PublicRoomState) => void;
  'rooms:updated': (rooms: PublicRoomSummary[]) => void;
  'room:joined': (payload: { roomCode: string; playerId: string; sessionToken: string }) => void;
  'room:error': (payload: { code: string; message: string }) => void;
  'room:chat': (payload: { senderId: string; senderName: string; message: string; timestamp: number }) => void;
  'game:started': (payload: { initialState: SanitizedGameState; coinWinnerId: string }) => void;
  'game:state_update': (payload: { state: SanitizedGameState; events: VisualEvent[] }) => void;
  'game:action_rejected': (payload: { reason: string }) => void;
  'game:opponent_status': (payload: { connected: boolean; reconnectDeadline?: number }) => void;
}
