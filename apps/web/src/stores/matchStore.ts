import { create } from 'zustand';
import { io, type Socket } from 'socket.io-client';
import {
  chooseAiAction,
  createMatch,
  dispatch,
  sanitizeGameStateForPlayer,
  STARTER_DECKS,
  type ClientToServerEvents,
  type DeckList,
  type GameAction,
  type GameState,
  type PublicRoomState,
  type SanitizedGameState,
  type ServerToClientEvents,
  type VisualEvent,
} from '@dvht/shared-engine';
import { getServerUrl } from '../utils/serverUrl';
import { useAuthStore } from './authStore';
import { soundEngine } from '../audio/soundEngine';

export interface ChatMessage {
  senderId: string;
  senderName: string;
  message: string;
  timestamp: number;
}

type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function getOrCreateSessionToken(): string {
  const existing = sessionStorage.getItem('dvht_session_token');
  if (existing) return existing;
  const tok = `st_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  sessionStorage.setItem('dvht_session_token', tok);
  return tok;
}

function playEventSound(ev: VisualEvent): void {
  switch (ev.type) {
    case 'CARD_DRAWN':
      soundEngine.playDraw();
      break;
    case 'CARD_SUMMONED':
    case 'TOKEN_SPAWNED':
      soundEngine.playSummon();
      break;
    case 'SPELL_ACTIVATED':
    case 'EFFECT_ACTIVATED':
      soundEngine.playSpell();
      break;
    case 'TRAP_ACTIVATED':
      soundEngine.playTrap();
      break;
    case 'ATTACK_DECLARED':
      soundEngine.playAttack();
      break;
    case 'LP_CHANGED':
      if (ev.delta < 0) soundEngine.playDamage();
      else soundEngine.playHeal();
      break;
    case 'CARD_DESTROYED':
      soundEngine.playDamage();
      break;
    default:
      break;
  }
}

export type ClientGameAction = GameAction extends infer A
  ? A extends GameAction
    ? Omit<A, 'playerId'>
    : never
  : never;

interface MatchStore {
  mode: 'IDLE' | 'PVP' | 'SOLO';
  socket: AppSocket | null;
  connected: boolean;
  myPlayerId: string | null;
  roomCode: string | null;
  roomState: PublicRoomState | null;
  roomError: string | null;
  chatMessages: ChatMessage[];

  gameState: SanitizedGameState | null;
  soloRawState: GameState | null;
  eventQueue: VisualEvent[];
  activeVisualEvent: VisualEvent | null;
  actionError: string | null;
  opponentConnected: boolean;
  reconnectDeadline?: number;

  // Room / PvP methods
  connectPvp: (
    targetCode: string,
    displayName: string,
    deck: DeckList,
    options?: { isPublic?: boolean; expectedRoomId?: string },
  ) => void;
  selectRoomDeck: (deck: DeckList) => void;
  toggleReady: (ready: boolean) => void;
  setRoomVisibility: (isPublic: boolean) => void;
  sendChat: (message: string) => void;
  requestRematch: () => void;
  leavePvp: () => void;

  // Solo AI methods
  startSoloMatch: (displayName: string, playerDeck: DeckList, botDeck?: DeckList) => void;

  // Shared game actions
  sendGameAction: (action: ClientGameAction) => void;
  shiftVisualEvent: () => void;
  clearActionError: () => void;
}

let aiTimer: ReturnType<typeof setTimeout> | null = null;
let eventTimer: ReturnType<typeof setTimeout> | null = null;

export const useMatchStore = create<MatchStore>((set, get) => {
  const enqueueEvents = (events: VisualEvent[]) => {
    if (events.length === 0) return;
    set((s) => ({ eventQueue: [...s.eventQueue, ...events] }));
    pumpEventQueue();
  };

  const pumpEventQueue = () => {
    if (eventTimer) return;
    const { eventQueue } = get();
    if (eventQueue.length === 0) {
      set({ activeVisualEvent: null });
      return;
    }
    const [head, ...rest] = eventQueue;
    if (!head) return;
    playEventSound(head);
    set({ activeVisualEvent: head, eventQueue: rest });

    const duration =
      head.type === 'ATTACK_DECLARED' || head.type === 'LP_CHANGED' || head.type === 'CARD_SUMMONED'
        ? 750
        : 450;

    eventTimer = setTimeout(() => {
      eventTimer = null;
      pumpEventQueue();
    }, duration);
  };

  const scheduleAiStep = () => {
    if (aiTimer) {
      clearTimeout(aiTimer);
      aiTimer = null;
    }
    const { mode, soloRawState } = get();
    if (mode !== 'SOLO' || !soloRawState || soloRawState.winnerId) return;

    const needsBot =
      soloRawState.pendingPrompt?.waitingPlayerId === 'bot' ||
      (!soloRawState.pendingPrompt && soloRawState.activePlayerId === 'bot');
    if (!needsBot) return;

    aiTimer = setTimeout(() => {
      const cur = get().soloRawState;
      if (!cur || cur.winnerId) return;
      const action = chooseAiAction(cur, 'bot');
      if (!action) return;
      const res = dispatch(cur, action);
      if (res.error) return;
      set({
        soloRawState: res.nextState,
        gameState: sanitizeGameStateForPlayer(res.nextState, 'human'),
      });
      enqueueEvents(res.events);
      scheduleAiStep();
    }, 600);
  };

  return {
    mode: 'IDLE',
    socket: null,
    connected: false,
    myPlayerId: null,
    roomCode: null,
    roomState: null,
    roomError: null,
    chatMessages: [],
    gameState: null,
    soloRawState: null,
    eventQueue: [],
    activeVisualEvent: null,
    actionError: null,
    opponentConnected: true,

    connectPvp: (targetCode, displayName, deck, options) => {
      const prev = get().socket;
      if (prev) prev.disconnect();
      if (aiTimer) clearTimeout(aiTimer);

      const token = getOrCreateSessionToken();
      const serverUrl = getServerUrl();
      const socket: AppSocket = io(serverUrl, {
        transports: ['polling', 'websocket'],
      });

      set({
        mode: 'PVP',
        socket,
        connected: false,
        roomError: null,
        chatMessages: [],
        gameState: null,
        soloRawState: null,
        opponentConnected: true,
      });

      socket.on('connect', () => {
        set({ connected: true });
        const savedRoom = sessionStorage.getItem('dvht_room_code');
        const authToken = useAuthStore.getState().token ?? undefined;
        if (targetCode === 'NEW') {
          socket.emit('room:create', {
            displayName,
            sessionToken: token,
            authToken,
            isPublic: options?.isPublic ?? true,
          });
        } else if (savedRoom && savedRoom.toUpperCase() === targetCode.toUpperCase()) {
          socket.emit('room:reconnect', { roomCode: targetCode, sessionToken: token });
        } else {
          socket.emit('room:join', {
            roomCode: targetCode,
            displayName,
            sessionToken: token,
            authToken,
            expectedRoomId: options?.expectedRoomId,
          });
        }
      });

      socket.on('disconnect', () => {
        set({ connected: false });
      });

      socket.on('connect_error', () => {
        set({
          connected: false,
          roomError:
            'Không thể kết nối tới máy chủ đấu Online (có thể server đang khởi động lại, vui lòng đợi 30–50 giây hoặc kiểm tra VITE_SERVER_URL).',
        });
      });

      socket.on('room:joined', (payload) => {
        sessionStorage.setItem('dvht_room_code', payload.roomCode);
        set({
          myPlayerId: payload.playerId,
          roomCode: payload.roomCode,
          roomError: null,
        });
        socket.emit('room:select_deck', {
          deckName: deck.name,
          mainDeck: deck.mainDeck,
          extraDeck: deck.extraDeck,
        });
      });

      socket.on('room:updated', (room) => {
        set({ roomState: room });
      });

      socket.on('room:error', (err) => {
        set({ roomError: err.message });
        // Fallback: if reconnect failed because room state didn't have token, try normal join
        if (err.code === 'RECONNECT_FAILED' && targetCode !== 'NEW') {
          sessionStorage.removeItem('dvht_room_code');
          socket.emit('room:join', { roomCode: targetCode, displayName, sessionToken: token });
        }
      });

      socket.on('room:chat', (msg) => {
        set((s) => ({ chatMessages: [...s.chatMessages.slice(-49), msg] }));
      });

      socket.on('game:started', (payload) => {
        soundEngine.playSummon();
        set({ gameState: payload.initialState, actionError: null, opponentConnected: true });
      });

      socket.on('game:state_update', (payload) => {
        set({ gameState: payload.state, actionError: null });
        enqueueEvents(payload.events);
        if (payload.state.winnerId) {
          if (payload.state.winnerId === get().myPlayerId) soundEngine.playVictory();
          else soundEngine.playDefeat();
        }
      });

      socket.on('game:action_rejected', (payload) => {
        set({ actionError: payload.reason });
        setTimeout(() => {
          if (get().actionError === payload.reason) set({ actionError: null });
        }, 3000);
      });

      socket.on('game:opponent_status', (payload) => {
        set({ opponentConnected: payload.connected, reconnectDeadline: payload.reconnectDeadline });
      });
    },

    selectRoomDeck: (deck) => {
      const sock = get().socket;
      if (!sock) return;
      sock.emit('room:select_deck', {
        deckName: deck.name,
        mainDeck: deck.mainDeck,
        extraDeck: deck.extraDeck,
      });
    },

    toggleReady: (ready) => {
      get().socket?.emit('room:toggle_ready', { ready });
    },

    setRoomVisibility: (isPublic) => {
      get().socket?.emit('room:set_visibility', { isPublic });
    },

    sendChat: (message) => {
      get().socket?.emit('room:chat', { message });
    },

    requestRematch: () => {
      get().socket?.emit('game:rematch');
    },

    leavePvp: () => {
      const sock = get().socket;
      if (sock) {
        sock.emit('room:leave');
        sock.disconnect();
      }
      sessionStorage.removeItem('dvht_room_code');
      set({
        mode: 'IDLE',
        socket: null,
        connected: false,
        roomCode: null,
        roomState: null,
        gameState: null,
      });
    },

    startSoloMatch: (displayName, playerDeck, botDeck) => {
      if (aiTimer) clearTimeout(aiTimer);
      const prev = get().socket;
      if (prev) prev.disconnect();

      const chosenBotDeck = botDeck ?? STARTER_DECKS[2]!;
      const raw = createMatch({
        matchId: `solo_${Date.now()}`,
        players: [
          {
            playerId: 'human',
            displayName: displayName || 'Kỳ Thủ',
            mainDeck: playerDeck.mainDeck,
            extraDeck: playerDeck.extraDeck,
          },
          {
            playerId: 'bot',
            displayName: `AI (${chosenBotDeck.name})`,
            mainDeck: chosenBotDeck.mainDeck,
            extraDeck: chosenBotDeck.extraDeck,
          },
        ],
        firstPlayerId: 'human',
        seed: Date.now() >>> 0,
      });

      soundEngine.playSummon();
      set({
        mode: 'SOLO',
        socket: null,
        myPlayerId: 'human',
        soloRawState: raw,
        gameState: sanitizeGameStateForPlayer(raw, 'human'),
        actionError: null,
        opponentConnected: true,
        eventQueue: [],
        activeVisualEvent: null,
      });
    },

    sendGameAction: (partialAction) => {
      const { mode, socket, myPlayerId, soloRawState } = get();
      if (!myPlayerId) return;
      const fullAction = { ...partialAction, playerId: myPlayerId } as GameAction;

      if (mode === 'PVP') {
        socket?.emit('game:action', fullAction);
        return;
      }

      if (mode === 'SOLO' && soloRawState) {
        const res = dispatch(soloRawState, fullAction);
        if (res.error) {
          set({ actionError: res.error });
          setTimeout(() => {
            if (get().actionError === res.error) set({ actionError: null });
          }, 3000);
          return;
        }
        set({
          soloRawState: res.nextState,
          gameState: sanitizeGameStateForPlayer(res.nextState, 'human'),
          actionError: null,
        });
        enqueueEvents(res.events);
        if (res.nextState.winnerId) {
          if (res.nextState.winnerId === 'human') soundEngine.playVictory();
          else soundEngine.playDefeat();
        } else {
          scheduleAiStep();
        }
      }
    },

    shiftVisualEvent: () => pumpEventQueue(),
    clearActionError: () => set({ actionError: null }),
  };
});
