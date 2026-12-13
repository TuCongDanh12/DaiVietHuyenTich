import { create } from 'zustand';
import { STARTER_DECKS, validateDeck, type DeckList } from '@dvht/shared-engine';
import { getServerUrl } from '../utils/serverUrl';

const GUEST_STORAGE_KEY = 'dvht_custom_decks_v1';
const GUEST_ACTIVE_KEY = 'dvht_active_deck_v1';

function decksKeyForUser(username: string | null): string {
  return username ? `dvht_decks_user_${username.toLowerCase()}` : GUEST_STORAGE_KEY;
}

function activeKeyForUser(username: string | null): string {
  return username ? `dvht_active_deck_user_${username.toLowerCase()}` : GUEST_ACTIVE_KEY;
}

function loadSavedDecks(username: string | null): DeckList[] {
  try {
    const raw = localStorage.getItem(decksKeyForUser(username));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DeckList[]) : [];
  } catch {
    return [];
  }
}

function loadSavedActiveDeckId(username: string | null, decks: DeckList[]): string {
  try {
    const saved = localStorage.getItem(activeKeyForUser(username));
    if (saved) {
      const existsInCustom = decks.some((d) => d.id === saved);
      const existsInStarter = STARTER_DECKS.some((d) => d.id === saved);
      if (existsInCustom || existsInStarter) return saved;
    }
  } catch {
    // ignore
  }
  return decks[0]?.id ?? STARTER_DECKS[0]!.id;
}

function persistDecks(username: string | null, decks: DeckList[], activeDeckId?: string): void {
  try {
    localStorage.setItem(decksKeyForUser(username), JSON.stringify(decks));
    if (activeDeckId) {
      localStorage.setItem(activeKeyForUser(username), activeDeckId);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function encodeDeckBase64(deck: Pick<DeckList, 'name' | 'mainDeck' | 'extraDeck'>): string {
  const json = JSON.stringify({
    name: deck.name,
    mainDeck: deck.mainDeck,
    extraDeck: deck.extraDeck,
  });
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function decodeDeckBase64(code: string): Pick<DeckList, 'name' | 'mainDeck' | 'extraDeck'> | null {
  try {
    const bin = atob(code.trim());
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as { name?: unknown; mainDeck?: unknown; extraDeck?: unknown };
    if (
      typeof parsed.name === 'string' &&
      Array.isArray(parsed.mainDeck) &&
      Array.isArray(parsed.extraDeck)
    ) {
      return {
        name: parsed.name.slice(0, 40) || 'Bộ Bài Nhập Khẩu',
        mainDeck: parsed.mainDeck.filter((x): x is string => typeof x === 'string'),
        extraDeck: parsed.extraDeck.filter((x): x is string => typeof x === 'string'),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function mergeDeckLists(serverDecks: DeckList[], localDecks: DeckList[]): DeckList[] {
  const byId = new Map<string, DeckList>();
  for (const d of serverDecks) byId.set(d.id, d);
  for (const d of localDecks) {
    const prev = byId.get(d.id);
    if (!prev || (d.updatedAt ?? 0) > (prev.updatedAt ?? 0)) {
      byId.set(d.id, d);
    }
  }
  return Array.from(byId.values()).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
}

export type CloudSyncStatus = 'local' | 'syncing' | 'synced' | 'error';

interface DeckStoreState {
  authUsername: string | null;
  authToken: string | null;
  syncStatus: CloudSyncStatus;
  customDecks: DeckList[];
  activeDeckId: string;
  setAuthContext: (username: string | null, token: string | null) => void;
  mergeAndSyncServerDecks: (
    username: string,
    token: string,
    serverDecks: DeckList[],
    serverActiveId: string | null,
  ) => Promise<void>;
  syncNow: () => Promise<void>;
  setActiveDeckId: (id: string) => void;
  getAllDecks: () => (DeckList & { isStarter: boolean })[];
  getActiveDeck: () => DeckList & { isStarter: boolean };
  createBlankDeck: (name?: string) => DeckList;
  cloneDeck: (sourceId: string) => DeckList;
  createDeckWithCards: (input: { name: string; mainDeck: string[]; extraDeck: string[] }) => DeckList;
  updateDeck: (
    id: string,
    patch: Partial<Pick<DeckList, 'name' | 'mainDeck' | 'extraDeck'>>,
    immediate?: boolean,
  ) => void;
  deleteDeck: (id: string) => void;
  importDeckFromBase64: (code: string) => { ok: boolean; error?: string; deck?: DeckList };
}

let syncDebounce: ReturnType<typeof setTimeout> | null = null;

function scheduleCloudSync(syncFn: () => Promise<void>): void {
  if (syncDebounce) clearTimeout(syncDebounce);
  syncDebounce = setTimeout(() => {
    void syncFn();
  }, 300);
}

const initialGuestDecks = loadSavedDecks(null);
const initialGuestActive = loadSavedActiveDeckId(null, initialGuestDecks);

export const useDeckStore = create<DeckStoreState>((set, get) => ({
  authUsername: null,
  authToken: null,
  syncStatus: 'local',
  customDecks: initialGuestDecks,
  activeDeckId: initialGuestActive,

  setAuthContext: (username, token) => {
    const decks = loadSavedDecks(username);
    const active = loadSavedActiveDeckId(username, decks);
    set({
      authUsername: username,
      authToken: token,
      syncStatus: username && token ? 'synced' : 'local',
      customDecks: decks,
      activeDeckId: active,
    });
  },

  mergeAndSyncServerDecks: async (username, token, serverDecks, serverActiveId) => {
    const localUserDecks = loadSavedDecks(username);
    const merged = mergeDeckLists(serverDecks, localUserDecks);
    const candidateActive =
      localStorage.getItem(activeKeyForUser(username)) ?? serverActiveId ?? merged[0]?.id ?? STARTER_DECKS[0]!.id;
    const validActive =
      merged.some((d) => d.id === candidateActive) || STARTER_DECKS.some((d) => d.id === candidateActive)
        ? candidateActive
        : (merged[0]?.id ?? STARTER_DECKS[0]!.id);

    persistDecks(username, merged, validActive);
    set({
      authUsername: username,
      authToken: token,
      customDecks: merged,
      activeDeckId: validActive,
    });

    const needsUpload =
      merged.length !== serverDecks.length ||
      merged.some((d, i) => serverDecks[i]?.id !== d.id || serverDecks[i]?.updatedAt !== d.updatedAt) ||
      validActive !== serverActiveId;

    if (needsUpload) {
      await get().syncNow();
    } else {
      set({ syncStatus: 'synced' });
    }
  },

  syncNow: async () => {
    const { authToken, authUsername, customDecks, activeDeckId } = get();
    if (!authToken || !authUsername) {
      set({ syncStatus: 'local' });
      return;
    }
    set({ syncStatus: 'syncing' });
    try {
      const res = await fetch(`${getServerUrl()}/api/decks`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ decks: customDecks, activeDeckId }),
      });
      if (res.ok) {
        set({ syncStatus: 'synced' });
      } else {
        set({ syncStatus: 'error' });
      }
    } catch {
      set({ syncStatus: 'error' });
    }
  },

  setActiveDeckId: (id) => {
    const { authUsername, customDecks, syncNow } = get();
    persistDecks(authUsername, customDecks, id);
    set({ activeDeckId: id });
    if (get().authToken) scheduleCloudSync(syncNow);
  },

  getAllDecks: () => {
    const starters = STARTER_DECKS.map((d) => ({ ...d, isStarter: true }));
    const customs = get().customDecks.map((d) => ({ ...d, isStarter: false }));
    return [...customs, ...starters];
  },

  getActiveDeck: () => {
    const all = get().getAllDecks();
    return all.find((d) => d.id === get().activeDeckId) ?? all[0]!;
  },

  createBlankDeck: (name = 'Bộ Bài Mới') => {
    const { authUsername, customDecks, syncNow } = get();
    const newDeck: DeckList = {
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      mainDeck: [],
      extraDeck: [],
      updatedAt: Date.now(),
    };
    const next = [newDeck, ...customDecks];
    persistDecks(authUsername, next, newDeck.id);
    set({ customDecks: next, activeDeckId: newDeck.id });
    if (get().authToken) scheduleCloudSync(syncNow);
    return newDeck;
  },

  cloneDeck: (sourceId) => {
    const { authUsername, customDecks, getAllDecks, syncNow } = get();
    const all = getAllDecks();
    const src = all.find((d) => d.id === sourceId) ?? STARTER_DECKS[0]!;
    const newDeck: DeckList = {
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${src.name} (Bản sao)`,
      mainDeck: [...src.mainDeck],
      extraDeck: [...src.extraDeck],
      updatedAt: Date.now(),
    };
    const next = [newDeck, ...customDecks];
    persistDecks(authUsername, next, newDeck.id);
    set({ customDecks: next, activeDeckId: newDeck.id });
    if (get().authToken) scheduleCloudSync(syncNow);
    return newDeck;
  },

  createDeckWithCards: ({ name, mainDeck, extraDeck }) => {
    const { authUsername, customDecks, syncNow } = get();
    const newDeck: DeckList = {
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim().slice(0, 40) || 'Bộ Bài Tự Tạo',
      mainDeck: [...mainDeck],
      extraDeck: [...extraDeck],
      updatedAt: Date.now(),
    };
    const next = [newDeck, ...customDecks];
    persistDecks(authUsername, next, newDeck.id);
    set({ customDecks: next, activeDeckId: newDeck.id });
    if (get().authToken) void syncNow();
    return newDeck;
  },

  updateDeck: (id, patch, immediate = false) => {
    const { authUsername, customDecks, activeDeckId, syncNow } = get();
    const next = customDecks.map((d) =>
      d.id === id ? { ...d, ...patch, updatedAt: Date.now() } : d,
    );
    persistDecks(authUsername, next, activeDeckId);
    set({ customDecks: next });
    if (get().authToken) {
      if (immediate) {
        if (syncDebounce) clearTimeout(syncDebounce);
        void syncNow();
      } else {
        scheduleCloudSync(syncNow);
      }
    }
  },

  deleteDeck: (id) => {
    const { authUsername, customDecks, activeDeckId, syncNow } = get();
    const next = customDecks.filter((d) => d.id !== id);
    const fallbackId = next[0]?.id ?? STARTER_DECKS[0]!.id;
    const nextActive = activeDeckId === id ? fallbackId : activeDeckId;
    persistDecks(authUsername, next, nextActive);
    set({
      customDecks: next,
      activeDeckId: nextActive,
    });
    if (get().authToken) scheduleCloudSync(syncNow);
  },

  importDeckFromBase64: (code) => {
    const decoded = decodeDeckBase64(code);
    if (!decoded) return { ok: false, error: 'Mã bộ bài Base64 không hợp lệ.' };
    const check = validateDeck(decoded.mainDeck, decoded.extraDeck);
    if (!check.valid && decoded.mainDeck.length === 0) {
      return { ok: false, error: check.errors[0] ?? 'Dữ liệu bộ bài trống.' };
    }
    const { authUsername, customDecks, syncNow } = get();
    const newDeck: DeckList = {
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: decoded.name,
      mainDeck: decoded.mainDeck,
      extraDeck: decoded.extraDeck,
      updatedAt: Date.now(),
    };
    const next = [newDeck, ...customDecks];
    persistDecks(authUsername, next, newDeck.id);
    set({ customDecks: next, activeDeckId: newDeck.id });
    if (get().authToken) scheduleCloudSync(syncNow);
    return { ok: true, deck: newDeck };
  },
}));
