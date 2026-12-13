import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export interface StoredDeck {
  id: string;
  name: string;
  mainDeck: string[];
  extraDeck: string[];
  updatedAt: number;
}

export interface AccountRecord {
  username: string;
  displayName: string;
  passwordHash: string;
  decks: StoredDeck[];
  activeDeckId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface PublicAccountUser {
  username: string;
  displayName: string;
  createdAt: number;
}

export interface AuthTokenPayload {
  username: string;
  displayName: string;
  iat: number;
  exp: number;
}

interface AccountStorageBackend {
  get(username: string): Promise<AccountRecord | null>;
  set(record: AccountRecord): Promise<void>;
}

class InMemoryAccountBackend implements AccountStorageBackend {
  private readonly records = new Map<string, AccountRecord>();

  async get(username: string): Promise<AccountRecord | null> {
    return this.records.get(username) ?? null;
  }

  async set(record: AccountRecord): Promise<void> {
    this.records.set(record.username, record);
  }
}

class FileJsonAccountBackend implements AccountStorageBackend {
  private loaded = false;
  private records = new Map<string, AccountRecord>();
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, AccountRecord>;
      for (const [k, v] of Object.entries(parsed)) {
        if (v && typeof v.username === 'string') {
          this.records.set(k.toLowerCase(), v);
        }
      }
    } catch {
      // File may not exist yet on first run
    }
  }

  async get(username: string): Promise<AccountRecord | null> {
    await this.ensureLoaded();
    return this.records.get(username) ?? null;
  }

  async set(record: AccountRecord): Promise<void> {
    await this.ensureLoaded();
    this.records.set(record.username, record);
    const snapshot = JSON.stringify(Object.fromEntries(this.records.entries()), null, 2);
    this.writeQueue = this.writeQueue.then(async () => {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      await fs.writeFile(this.filePath, snapshot, 'utf8');
    });
    await this.writeQueue;
  }
}

class UpstashRedisAccountBackend implements AccountStorageBackend {
  constructor(
    private readonly url: string,
    private readonly token: string,
  ) {}

  private key(username: string): string {
    return `dvht:account:${username}`;
  }

  async get(username: string): Promise<AccountRecord | null> {
    const res = await fetch(`${this.url.replace(/\/+$/, '')}/get/${encodeURIComponent(this.key(username))}`, {
      headers: { Authorization: `Bearer ${this.token}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: string | null };
    if (!data.result) return null;
    try {
      return JSON.parse(data.result) as AccountRecord;
    } catch {
      return null;
    }
  }

  async set(record: AccountRecord): Promise<void> {
    const base = this.url.replace(/\/+$/, '');
    const res = await fetch(`${base}/set/${encodeURIComponent(this.key(record.username))}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(record),
    });
    if (!res.ok) {
      throw new Error(`Upstash write failed: ${res.status}`);
    }
  }
}

class SupabaseRestAccountBackend implements AccountStorageBackend {
  constructor(
    private readonly url: string,
    private readonly serviceKey: string,
  ) {}

  private baseEndpoint(): string {
    return `${this.url.replace(/\/+$/, '')}/rest/v1/dvht_accounts`;
  }

  private headers(): Record<string, string> {
    return {
      apikey: this.serviceKey,
      Authorization: `Bearer ${this.serviceKey}`,
      'Content-Type': 'application/json',
    };
  }

  async get(username: string): Promise<AccountRecord | null> {
    const res = await fetch(
      `${this.baseEndpoint()}?username=eq.${encodeURIComponent(username)}&select=data&limit=1`,
      { headers: this.headers() },
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as { data?: AccountRecord }[];
    return rows[0]?.data ?? null;
  }

  async set(record: AccountRecord): Promise<void> {
    const res = await fetch(`${this.baseEndpoint()}?on_conflict=username`, {
      method: 'POST',
      headers: {
        ...this.headers(),
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        username: record.username,
        data: record,
        updated_at: new Date(record.updatedAt).toISOString(),
      }),
    });
    if (!res.ok) {
      throw new Error(`Supabase write failed: ${res.status}`);
    }
  }
}

const USERNAME_RE = /^[a-z0-9_.-]{3,20}$/;
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hashHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function sanitizeDecks(raw: unknown): StoredDeck[] {
  if (!Array.isArray(raw)) return [];
  const out: StoredDeck[] = [];
  for (const item of raw.slice(0, 40)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.id !== 'string' || typeof obj.name !== 'string') continue;
    const mainDeck = Array.isArray(obj.mainDeck)
      ? obj.mainDeck.filter((x): x is string => typeof x === 'string').slice(0, 60)
      : [];
    const extraDeck = Array.isArray(obj.extraDeck)
      ? obj.extraDeck.filter((x): x is string => typeof x === 'string').slice(0, 15)
      : [];
    out.push({
      id: obj.id.slice(0, 60),
      name: obj.name.trim().slice(0, 40) || 'Bộ Bài Tự Tạo',
      mainDeck,
      extraDeck,
      updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
    });
  }
  return out;
}

export class AccountStore {
  private readonly backend: AccountStorageBackend;
  private readonly authSecret: string;

  constructor(options?: { inMemory?: boolean; filePath?: string; authSecret?: string }) {
    this.authSecret =
      options?.authSecret ?? process.env.AUTH_SECRET ?? 'dvht-dev-secret-set-AUTH_SECRET-in-production';

    if (options?.inMemory) {
      this.backend = new InMemoryAccountBackend();
    } else if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      this.backend = new SupabaseRestAccountBackend(
        process.env.SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY,
      );
    } else if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
      this.backend = new UpstashRedisAccountBackend(
        process.env.UPSTASH_REDIS_REST_URL,
        process.env.UPSTASH_REDIS_REST_TOKEN,
      );
    } else {
      const target = options?.filePath ?? path.resolve(process.cwd(), 'data', 'accounts.json');
      this.backend = new FileJsonAccountBackend(target);
    }
  }

  signToken(user: Pick<AccountRecord, 'username' | 'displayName'>): string {
    const now = Date.now();
    const payload: AuthTokenPayload = {
      username: user.username,
      displayName: user.displayName,
      iat: now,
      exp: now + TOKEN_TTL_MS,
    };
    const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', this.authSecret).update(body).digest('base64url');
    return `${body}.${sig}`;
  }

  verifyToken(token: string | undefined): AuthTokenPayload | null {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [body, sig] = parts;
    if (!body || !sig) return null;

    const expectedSig = crypto.createHmac('sha256', this.authSecret).update(body).digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    try {
      const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as AuthTokenPayload;
      if (!payload || typeof payload.username !== 'string' || typeof payload.exp !== 'number') return null;
      if (payload.exp < Date.now()) return null;
      return payload;
    } catch {
      return null;
    }
  }

  toPublicUser(rec: AccountRecord): PublicAccountUser {
    return {
      username: rec.username,
      displayName: rec.displayName,
      createdAt: rec.createdAt,
    };
  }

  async register(input: {
    username: string;
    password: string;
    displayName?: string;
    initialDecks?: unknown;
    activeDeckId?: string | null;
  }): Promise<{ ok: true; token: string; account: AccountRecord } | { ok: false; status: number; error: string }> {
    const username = (input.username ?? '').trim().toLowerCase();
    const password = input.password ?? '';
    const displayName = (input.displayName ?? '').trim().slice(0, 24) || username;

    if (!USERNAME_RE.test(username)) {
      return {
        ok: false,
        status: 400,
        error: 'Tên đăng nhập phải dài 3–20 ký tự, chỉ gồm chữ thường, số hoặc _ . -',
      };
    }
    if (password.length < 4 || password.length > 100) {
      return { ok: false, status: 400, error: 'Mật khẩu phải có từ 4 ký tự trở lên.' };
    }

    const existing = await this.backend.get(username);
    if (existing) {
      return { ok: false, status: 409, error: 'Tên đăng nhập này đã được sử dụng.' };
    }

    const now = Date.now();
    const account: AccountRecord = {
      username,
      displayName,
      passwordHash: hashPassword(password),
      decks: sanitizeDecks(input.initialDecks),
      activeDeckId: typeof input.activeDeckId === 'string' ? input.activeDeckId.slice(0, 60) : null,
      createdAt: now,
      updatedAt: now,
    };

    await this.backend.set(account);
    return { ok: true, token: this.signToken(account), account };
  }

  async login(input: {
    username: string;
    password: string;
  }): Promise<{ ok: true; token: string; account: AccountRecord } | { ok: false; status: number; error: string }> {
    const username = (input.username ?? '').trim().toLowerCase();
    const password = input.password ?? '';
    if (!username || !password) {
      return { ok: false, status: 400, error: 'Vui lòng nhập tên đăng nhập và mật khẩu.' };
    }

    const account = await this.backend.get(username);
    if (!account || !verifyPassword(password, account.passwordHash)) {
      return { ok: false, status: 401, error: 'Sai tên đăng nhập hoặc mật khẩu.' };
    }

    return { ok: true, token: this.signToken(account), account };
  }

  async getAccount(username: string): Promise<AccountRecord | null> {
    return this.backend.get(username.trim().toLowerCase());
  }

  async updateProfile(
    username: string,
    displayName: string,
  ): Promise<{ ok: true; token: string; account: AccountRecord } | { ok: false; status: number; error: string }> {
    const account = await this.backend.get(username.trim().toLowerCase());
    if (!account) {
      return { ok: false, status: 404, error: 'Tài khoản không còn tồn tại trên máy chủ.' };
    }
    const clean = displayName.trim().slice(0, 24);
    if (clean.length < 2) {
      return { ok: false, status: 400, error: 'Tên hiển thị phải có ít nhất 2 ký tự.' };
    }
    account.displayName = clean;
    account.updatedAt = Date.now();
    await this.backend.set(account);
    return { ok: true, token: this.signToken(account), account };
  }

  async saveDecks(
    username: string,
    decksRaw: unknown,
    activeDeckId?: string | null,
  ): Promise<{ ok: true; account: AccountRecord } | { ok: false; status: number; error: string }> {
    const account = await this.backend.get(username.trim().toLowerCase());
    if (!account) {
      return { ok: false, status: 404, error: 'Tài khoản không còn tồn tại trên máy chủ.' };
    }
    account.decks = sanitizeDecks(decksRaw);
    if (activeDeckId !== undefined) {
      account.activeDeckId = typeof activeDeckId === 'string' ? activeDeckId.slice(0, 60) : null;
    }
    account.updatedAt = Date.now();
    await this.backend.set(account);
    return { ok: true, account };
  }
}
