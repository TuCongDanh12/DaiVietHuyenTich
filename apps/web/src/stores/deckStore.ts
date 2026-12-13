import { create } from 'zustand';
import { STARTER_DECKS, validateDeck, type DeckList } from '@dvht/shared-engine';

const STORAGE_KEY = 'dvht_custom_decks_v1';

function loadSavedDecks(): DeckList[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DeckList[]) : [];
  } catch {
    return [];
  }
}

function persistDecks(decks: DeckList[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(decks));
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

interface DeckStoreState {
  customDecks: DeckList[];
  activeDeckId: string;
  setActiveDeckId: (id: string) => void;
  getAllDecks: () => (DeckList & { isStarter: boolean })[];
  getActiveDeck: () => DeckList & { isStarter: boolean };
  createBlankDeck: (name?: string) => DeckList;
  cloneDeck: (sourceId: string) => DeckList;
  updateDeck: (id: string, patch: Partial<Pick<DeckList, 'name' | 'mainDeck' | 'extraDeck'>>) => void;
  deleteDeck: (id: string) => void;
  importDeckFromBase64: (code: string) => { ok: boolean; error?: string; deck?: DeckList };
}

export const useDeckStore = create<DeckStoreState>((set, get) => ({
  customDecks: loadSavedDecks(),
  activeDeckId: STARTER_DECKS[0]!.id,

  setActiveDeckId: (id) => set({ activeDeckId: id }),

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
    const newDeck: DeckList = {
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      mainDeck: [],
      extraDeck: [],
      updatedAt: Date.now(),
    };
    const next = [newDeck, ...get().customDecks];
    persistDecks(next);
    set({ customDecks: next, activeDeckId: newDeck.id });
    return newDeck;
  },

  cloneDeck: (sourceId) => {
    const all = get().getAllDecks();
    const src = all.find((d) => d.id === sourceId) ?? STARTER_DECKS[0]!;
    const newDeck: DeckList = {
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${src.name} (Bản sao)`,
      mainDeck: [...src.mainDeck],
      extraDeck: [...src.extraDeck],
      updatedAt: Date.now(),
    };
    const next = [newDeck, ...get().customDecks];
    persistDecks(next);
    set({ customDecks: next, activeDeckId: newDeck.id });
    return newDeck;
  },

  updateDeck: (id, patch) => {
    const next = get().customDecks.map((d) =>
      d.id === id ? { ...d, ...patch, updatedAt: Date.now() } : d,
    );
    persistDecks(next);
    set({ customDecks: next });
  },

  deleteDeck: (id) => {
    const next = get().customDecks.filter((d) => d.id !== id);
    persistDecks(next);
    const fallbackId = next[0]?.id ?? STARTER_DECKS[0]!.id;
    set({
      customDecks: next,
      activeDeckId: get().activeDeckId === id ? fallbackId : get().activeDeckId,
    });
  },

  importDeckFromBase64: (code) => {
    const decoded = decodeDeckBase64(code);
    if (!decoded) return { ok: false, error: 'Mã bộ bài Base64 không hợp lệ.' };
    const check = validateDeck(decoded.mainDeck, decoded.extraDeck);
    if (!check.valid && decoded.mainDeck.length === 0) {
      return { ok: false, error: check.errors[0] ?? 'Dữ liệu bộ bài trống.' };
    }
    const newDeck: DeckList = {
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: decoded.name,
      mainDeck: decoded.mainDeck,
      extraDeck: decoded.extraDeck,
      updatedAt: Date.now(),
    };
    const next = [newDeck, ...get().customDecks];
    persistDecks(next);
    set({ customDecks: next, activeDeckId: newDeck.id });
    return { ok: true, deck: newDeck };
  },
}));
