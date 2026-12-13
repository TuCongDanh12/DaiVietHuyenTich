import { create } from 'zustand';
import type { DeckList } from '@dvht/shared-engine';
import { getSavedGuestName, getServerUrl, saveGuestName } from '../utils/serverUrl';
import { useDeckStore } from './deckStore';

export interface AuthUser {
  username: string;
  displayName: string;
  createdAt?: number;
}

interface AuthSessionSnapshot {
  token: string;
  user: AuthUser;
}

const AUTH_STORAGE_KEY = 'dvht_auth_v1';

function loadAuthSnapshot(): AuthSessionSnapshot | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSessionSnapshot>;
    if (
      parsed &&
      typeof parsed.token === 'string' &&
      parsed.user &&
      typeof parsed.user.username === 'string' &&
      typeof parsed.user.displayName === 'string'
    ) {
      return { token: parsed.token, user: parsed.user };
    }
    return null;
  } catch {
    return null;
  }
}

function saveAuthSnapshot(snapshot: AuthSessionSnapshot | null): void {
  try {
    if (!snapshot) {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    } else {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(snapshot));
    }
  } catch {
    // ignore storage errors
  }
}

interface AuthStoreState {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  error: string | null;
  hydrated: boolean;
  serverNotice: string | null;
  clearError: () => void;
  initAuth: () => Promise<void>;
  register: (input: { username: string; password: string; displayName: string }) => Promise<boolean>;
  login: (input: { username: string; password: string }) => Promise<boolean>;
  updateDisplayName: (displayName: string) => Promise<boolean>;
  logout: () => void;
  getEffectiveDisplayName: () => string;
}

const initialSnapshot = loadAuthSnapshot();
if (initialSnapshot) {
  useDeckStore.getState().setAuthContext(initialSnapshot.user.username, initialSnapshot.token);
}

export const useAuthStore = create<AuthStoreState>((set, get) => ({
  user: initialSnapshot?.user ?? null,
  token: initialSnapshot?.token ?? null,
  loading: false,
  error: null,
  hydrated: false,
  serverNotice: null,

  clearError: () => set({ error: null }),

  getEffectiveDisplayName: () => {
    const u = get().user;
    if (u?.displayName) return u.displayName;
    return getSavedGuestName();
  },

  initAuth: async () => {
    if (get().hydrated) return;
    set({ hydrated: true });
    const snap = loadAuthSnapshot();
    if (!snap) return;

    useDeckStore.getState().setAuthContext(snap.user.username, snap.token);

    try {
      const res = await fetch(`${getServerUrl()}/api/auth/me`, {
        headers: { Authorization: `Bearer ${snap.token}` },
      });
      if (res.status === 401) {
        saveAuthSnapshot(null);
        useDeckStore.getState().setAuthContext(null, null);
        set({ user: null, token: null });
        return;
      }
      if (res.status === 404) {
        // Ephemeral server disk reset (e.g. Render free sleep); keep local cached decks safe
        set({
          serverNotice:
            'Máy chủ PvP vừa khởi động lại, bộ bài của bạn vẫn được giữ an toàn trên trình duyệt. Nếu tạo phòng PvP cần danh tính xác thực, hãy đăng ký lại hoặc đăng nhập lại.',
        });
        return;
      }
      if (!res.ok) return;

      const data = (await res.json()) as {
        user: AuthUser;
        decks: DeckList[];
        activeDeckId: string | null;
      };
      const updatedSnap = { token: snap.token, user: data.user };
      saveAuthSnapshot(updatedSnap);
      saveGuestName(data.user.displayName);
      set({ user: data.user, token: snap.token, serverNotice: null });
      await useDeckStore
        .getState()
        .mergeAndSyncServerDecks(data.user.username, snap.token, data.decks, data.activeDeckId);
    } catch {
      // Offline or Render waking up; keep cached session & local decks
    }
  },

  register: async ({ username, password, displayName }) => {
    set({ loading: true, error: null, serverNotice: null });
    try {
      const currentGuestDecks = useDeckStore.getState().customDecks;
      const currentActiveId = useDeckStore.getState().activeDeckId;
      const res = await fetch(`${getServerUrl()}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          password,
          displayName,
          initialDecks: currentGuestDecks,
          activeDeckId: currentActiveId,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        token?: string;
        user?: AuthUser;
        decks?: DeckList[];
        activeDeckId?: string | null;
      };
      if (!res.ok || !data.token || !data.user) {
        set({ loading: false, error: data.error ?? 'Đăng ký thất bại.' });
        return false;
      }

      saveAuthSnapshot({ token: data.token, user: data.user });
      saveGuestName(data.user.displayName);
      useDeckStore.getState().setAuthContext(data.user.username, data.token);
      await useDeckStore
        .getState()
        .mergeAndSyncServerDecks(data.user.username, data.token, data.decks ?? [], data.activeDeckId ?? null);

      set({ user: data.user, token: data.token, loading: false, error: null });
      return true;
    } catch {
      set({
        loading: false,
        error: 'Không kết nối được máy chủ (nếu server đang ngủ hãy chờ 30–50 giây rồi thử lại).',
      });
      return false;
    }
  },

  login: async ({ username, password }) => {
    set({ loading: true, error: null, serverNotice: null });
    try {
      const res = await fetch(`${getServerUrl()}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = (await res.json()) as {
        error?: string;
        token?: string;
        user?: AuthUser;
        decks?: DeckList[];
        activeDeckId?: string | null;
      };
      if (!res.ok || !data.token || !data.user) {
        set({ loading: false, error: data.error ?? 'Đăng nhập thất bại.' });
        return false;
      }

      saveAuthSnapshot({ token: data.token, user: data.user });
      saveGuestName(data.user.displayName);
      useDeckStore.getState().setAuthContext(data.user.username, data.token);
      await useDeckStore
        .getState()
        .mergeAndSyncServerDecks(data.user.username, data.token, data.decks ?? [], data.activeDeckId ?? null);

      set({ user: data.user, token: data.token, loading: false, error: null });
      return true;
    } catch {
      set({
        loading: false,
        error: 'Không kết nối được máy chủ (nếu server đang ngủ hãy chờ 30–50 giây rồi thử lại).',
      });
      return false;
    }
  },

  updateDisplayName: async (displayName) => {
    const clean = displayName.trim().slice(0, 24);
    if (clean.length < 2) {
      set({ error: 'Tên hiển thị phải có ít nhất 2 ký tự.' });
      return false;
    }
    saveGuestName(clean);
    const { token, user } = get();
    if (!token || !user) return true;

    set({ loading: true, error: null });
    try {
      const res = await fetch(`${getServerUrl()}/api/auth/profile`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ displayName: clean }),
      });
      const data = (await res.json()) as { error?: string; token?: string; user?: AuthUser };
      if (!res.ok || !data.token || !data.user) {
        // Fallback: if old server instance returned 404 due to ephemeral disk reset, update local display name safely
        if (res.status === 404) {
          const updatedUser = { ...user, displayName: clean };
          saveAuthSnapshot({ token, user: updatedUser });
          set({ user: updatedUser, loading: false, error: null });
          return true;
        }
        set({ loading: false, error: data.error ?? 'Cập nhật tên thất bại.' });
        return false;
      }
      saveAuthSnapshot({ token: data.token, user: data.user });
      useDeckStore.getState().setAuthContext(data.user.username, data.token);
      set({ user: data.user, token: data.token, loading: false, error: null });
      return true;
    } catch {
      const updatedUser = { ...user, displayName: clean };
      saveAuthSnapshot({ token, user: updatedUser });
      set({ user: updatedUser, loading: false, error: null });
      return true;
    }
  },

  logout: () => {
    saveAuthSnapshot(null);
    useDeckStore.getState().setAuthContext(null, null);
    set({ user: null, token: null, error: null, serverNotice: null });
  },
}));
