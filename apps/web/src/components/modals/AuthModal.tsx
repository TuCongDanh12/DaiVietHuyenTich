import { useEffect, useState, type FormEvent } from 'react';
import { LogIn, ShieldCheck, UserPlus, X } from 'lucide-react';
import { useAuthStore } from '../../stores/authStore';

export function AuthModal({
  open,
  onClose,
  initialMode = 'login',
  prefillUsername = '',
  prefillDisplayName = '',
}: {
  open: boolean;
  onClose: () => void;
  initialMode?: 'login' | 'register';
  prefillUsername?: string;
  prefillDisplayName?: string;
}) {
  const { login, register, loading, error, clearError } = useAuthStore();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [username, setUsername] = useState(prefillUsername);
  const [displayName, setDisplayName] = useState(prefillDisplayName);
  const [password, setPassword] = useState('');

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      if (prefillUsername) setUsername(prefillUsername);
      if (prefillDisplayName) setDisplayName(prefillDisplayName);
      clearError();
    }
  }, [open, initialMode, prefillUsername, prefillDisplayName, clearError]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const ok =
      mode === 'login'
        ? await login({ username, password })
        : await register({ username, password, displayName: displayName || username });
    if (ok) {
      setPassword('');
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#16100d] border border-amber-500/45 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-black/45 border-b border-amber-500/20 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-400" />
            <h2 className="text-lg font-bold text-amber-200">
              {mode === 'login' ? 'Đăng Nhập Kỳ Thủ' : 'Đăng Ký Tài Khoản Mới'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-amber-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-4 flex gap-2">
          <button
            type="button"
            onClick={() => {
              clearError();
              setMode('login');
            }}
            className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
              mode === 'login'
                ? 'bg-amber-500 text-stone-950'
                : 'bg-stone-900 text-amber-200/75 border border-amber-500/20'
            }`}
          >
            <LogIn className="w-3.5 h-3.5" /> Đăng Nhập
          </button>
          <button
            type="button"
            onClick={() => {
              clearError();
              setMode('register');
            }}
            className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
              mode === 'register'
                ? 'bg-amber-500 text-stone-950'
                : 'bg-stone-900 text-amber-200/75 border border-amber-500/20'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" /> Đăng Ký
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/25 text-xs text-amber-100/85 leading-relaxed">
            Bộ bài tự tạo được lưu gắn liền với tài khoản của bạn. Khi đấu PvP, đối thủ sẽ thấy tên và{' '}
            <strong className="text-emerald-300">@tài_khoản</strong> xác thực của bạn.
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-950/85 border border-rose-500/50 text-xs font-semibold text-rose-200">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-amber-300 mb-1">
              Tên đăng nhập <span className="text-amber-200/50 font-normal">(viết liền, không dấu, 3–20 ký tự)</span>
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={20}
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.-]/g, ''))}
              placeholder="vd: danh123"
              className="w-full px-3.5 py-2 rounded-xl bg-black/55 border border-amber-500/35 text-sm text-amber-50 placeholder-amber-200/30 focus:outline-none focus:border-amber-400"
            />
          </div>

          {mode === 'register' && (
            <div>
              <label className="block text-xs font-semibold text-amber-300 mb-1">
                Tên hiển thị trong trận
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={24}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="vd: Danh Trần"
                className="w-full px-3.5 py-2 rounded-xl bg-black/55 border border-amber-500/35 text-sm text-amber-50 placeholder-amber-200/30 focus:outline-none focus:border-amber-400"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-amber-300 mb-1">Mật khẩu (tối thiểu 4 ký tự)</label>
            <input
              type="password"
              required
              minLength={4}
              maxLength={100}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              className="w-full px-3.5 py-2 rounded-xl bg-black/55 border border-amber-500/35 text-sm text-amber-50 placeholder-amber-200/30 focus:outline-none focus:border-amber-400"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-yellow-600 hover:from-amber-500 hover:to-yellow-500 disabled:opacity-50 text-stone-950 font-extrabold text-sm cursor-pointer transition"
          >
            {loading
              ? 'Đang xử lý...'
              : mode === 'login'
                ? 'Đăng Nhập & Đồng Bộ Bộ Bài'
                : 'Tạo Tài Khoản & Lưu Bộ Bài'}
          </button>
        </form>
      </div>
    </div>
  );
}
