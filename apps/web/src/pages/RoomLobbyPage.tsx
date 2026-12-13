import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Copy, Globe, Lock, LogIn, Send, ShieldCheck, Users } from 'lucide-react';
import { DongSonBackdrop } from '../components/DongSonBackdrop';
import { AuthModal } from '../components/modals/AuthModal';
import { useAuthStore } from '../stores/authStore';
import { useDeckStore } from '../stores/deckStore';
import { useMatchStore } from '../stores/matchStore';
import { saveGuestName } from '../utils/serverUrl';
import { DuelArenaPage } from './DuelArenaPage';

export function RoomLobbyPage() {
  const { code = 'NEW' } = useParams<{ code: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { getAllDecks, activeDeckId, setActiveDeckId, getActiveDeck } = useDeckStore();
  const {
    connected,
    roomCode,
    roomState,
    roomError,
    myPlayerId,
    chatMessages,
    gameState,
    connectPvp,
    selectRoomDeck,
    toggleReady,
    setRoomVisibility,
    sendChat,
    leavePvp,
  } = useMatchStore();

  const { user, getEffectiveDisplayName } = useAuthStore();
  const [displayName, setDisplayName] = useState(() => getEffectiveDisplayName());
  const [nameConfirmed, setNameConfirmed] = useState(
    () =>
      Boolean(user) ||
      Boolean(localStorage.getItem('dvht_display_name')) ||
      Boolean(sessionStorage.getItem('dvht_display_name')) ||
      code === 'NEW',
  );
  const [chatInput, setChatInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);

  useEffect(() => {
    if (user?.displayName) {
      setDisplayName(user.displayName);
      setNameConfirmed(true);
    }
  }, [user]);

  const decks = getAllDecks();
  const activeDeck = getActiveDeck();

  useEffect(() => {
    if (!nameConfirmed) return;
    const st = useMatchStore.getState();
    if (
      code !== 'NEW' &&
      st.mode === 'PVP' &&
      st.socket?.connected &&
      st.roomCode?.toUpperCase() === code.toUpperCase()
    ) {
      return;
    }
    const isPublic = searchParams.get('public') !== '0';
    const expectedRoomId = (location.state as { expectedRoomId?: string } | null)?.expectedRoomId;
    connectPvp(code, displayName, activeDeck, { isPublic, expectedRoomId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nameConfirmed, code]);

  // Only leave PvP room when actually leaving RoomLobbyPage (not when /room/NEW -> /room/:code)
  useEffect(() => {
    return () => {
      leavePvp();
    };
  }, [leavePvp]);

  // Update URL bar once server assigns 6-char room code
  useEffect(() => {
    if (roomCode && code === 'NEW') {
      navigate(`/room/${roomCode}`, { replace: true });
    }
  }, [roomCode, code, navigate]);

  if (gameState) {
    return <DuelArenaPage />;
  }

  const me = roomState?.players.find((p) => p.playerId === myPlayerId);
  const inviteUrl = roomCode ? `${window.location.origin}/room/${roomCode}` : '';

  const copyInvite = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleSendChat = () => {
    if (!chatInput.trim()) return;
    sendChat(chatInput);
    setChatInput('');
  };

  if (!nameConfirmed) {
    return (
      <div className="relative min-h-screen flex items-center justify-center p-4">
        <DongSonBackdrop />
        <div className="relative z-10 w-full max-w-md p-6 rounded-2xl bg-[#16100d]/95 border border-amber-500/40 shadow-2xl space-y-4">
          <h2 className="font-display text-2xl font-bold text-amber-200">Vào Phòng Đấu {code}</h2>
          <p className="text-xs text-amber-100/70">Nhập tên hiển thị của bạn trước khi tham gia phòng PvP.</p>
          <input
            type="text"
            maxLength={24}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                saveGuestName(displayName);
                setNameConfirmed(true);
              }
            }}
            className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-amber-500/35 text-amber-50"
          />
          <button
            onClick={() => {
              saveGuestName(displayName);
              setNameConfirmed(true);
            }}
            className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-stone-950 font-bold text-sm cursor-pointer"
          >
            Tham Gia Phòng
          </button>
          <button
            onClick={() => setAuthOpen(true)}
            className="w-full py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-amber-500/25 text-amber-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" /> Hoặc Đăng Nhập Tài Khoản Để Lấy Bộ Bài Tự Tạo
          </button>
        </div>
        <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
      </div>
    );
  }

  return (
    <div className="relative min-h-screen flex flex-col items-center justify-center p-4">
      <DongSonBackdrop />

      <div className="relative z-10 w-full max-w-4xl space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                leavePvp();
                navigate('/');
              }}
              className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" /> Rời Phòng
            </button>
            <button
              onClick={() => {
                leavePvp();
                navigate('/rooms');
              }}
              className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-amber-500/25 text-xs font-semibold text-amber-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" /> Danh Sách Phòng
            </button>
          </div>

          <div className="text-xs flex items-center gap-2">
            <span className={`w-2.5 h-2.5 rounded-full ${connected ? 'bg-emerald-400' : 'bg-rose-400 animate-pulse'}`} />
            <span className="text-amber-200/80">{connected ? 'Đã kết nối máy chủ PvP' : 'Đang kết nối...'}</span>
          </div>
        </div>

        {roomError && (
          <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-500/50 text-xs text-rose-200 font-semibold flex flex-wrap items-center justify-between gap-2">
            <span>{roomError}</span>
            <button
              onClick={() => {
                leavePvp();
                navigate('/rooms');
              }}
              className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
            >
              Về Danh Sách Phòng
            </button>
          </div>
        )}

        {/* Room Code & Invite Card */}
        <div className="p-6 rounded-2xl bg-[#16100d]/95 border border-amber-500/35 shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs uppercase tracking-widest text-amber-300/75 font-semibold">Mã Phòng PvP</p>
              {roomState && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold border ${
                    roomState.isPublic
                      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                      : 'bg-rose-500/15 border-rose-400/40 text-rose-300'
                  }`}
                >
                  {roomState.isPublic ? (
                    <>
                      <Globe className="w-3 h-3" /> Công Khai
                    </>
                  ) : (
                    <>
                      <Lock className="w-3 h-3" /> Riêng Tư
                    </>
                  )}
                </span>
              )}
              {roomState && roomState.hostId === myPlayerId && roomState.status === 'WAITING' && (
                <button
                  onClick={() => setRoomVisibility(!roomState.isPublic)}
                  className="px-2.5 py-0.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-amber-500/30 text-[11px] font-semibold text-amber-200 cursor-pointer"
                >
                  {roomState.isPublic ? 'Đổi sang Riêng Tư' : 'Đổi sang Công Khai'}
                </button>
              )}
            </div>
            <h1 className="font-display text-4xl font-black tracking-[0.2em] text-amber-300">
              {roomCode ?? '......'}
            </h1>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-2 w-full sm:w-auto">
            <input
              type="text"
              readOnly
              value={inviteUrl}
              className="w-full sm:w-64 px-3 py-2 rounded-xl bg-black/50 border border-amber-500/25 text-xs font-mono text-amber-100/80"
            />
            <button
              onClick={copyInvite}
              className="w-full sm:w-auto px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-stone-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Đã Copy!' : 'Copy Link Mời'}
            </button>
          </div>
        </div>

        {/* Players & Deck Selection */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* 2 Player Slots */}
          <div className="p-5 rounded-2xl bg-[#16100d]/95 border border-amber-500/30 space-y-4">
            <h2 className="text-sm font-bold text-amber-200 flex items-center gap-2">
              <Users className="w-4 h-4 text-amber-400" /> Kỳ Thủ Trong Phòng ({roomState?.players.length ?? 0}/2)
            </h2>

            <div className="space-y-3">
              {[0, 1].map((idx) => {
                const p = roomState?.players[idx];
                if (!p) {
                  return (
                    <div
                      key={idx}
                      className="p-4 rounded-xl border border-dashed border-amber-500/25 bg-black/25 text-xs text-amber-200/50 text-center"
                    >
                      Đang chờ bạn bè vào phòng...
                    </div>
                  );
                }
                const isMe = p.playerId === myPlayerId;
                return (
                  <div
                    key={p.playerId}
                    className={`p-3.5 rounded-xl border flex items-center justify-between ${
                      p.ready
                        ? 'bg-emerald-950/40 border-emerald-500/50'
                        : 'bg-black/40 border-amber-500/25'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-sm text-amber-100 flex flex-wrap items-center gap-1.5">
                        <span>{p.displayName}</span>
                        {p.username ? (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-mono font-semibold text-emerald-300">
                            @{p.username}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-stone-800 text-[10px] text-amber-200/60">
                            Khách
                          </span>
                        )}
                        {isMe && <span className="text-xs text-amber-400">(Bạn)</span>}
                      </div>
                      <div className="text-xs text-amber-200/70">Bộ bài: {p.deckName ?? 'Chưa chọn'}</div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                        p.ready ? 'bg-emerald-500 text-stone-950' : 'bg-stone-800 text-amber-200/70'
                      }`}
                    >
                      {p.ready ? 'Sẵn Sàng' : 'Đang Chuẩn Bị'}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* My Deck Selector & Ready Button */}
            <div className="pt-2 space-y-3 border-t border-amber-500/20">
              <div>
                <label className="block text-xs font-semibold text-amber-300/80 mb-1">
                  Chọn Bộ Bài Xuất Trận
                </label>
                <select
                  value={activeDeckId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setActiveDeckId(id);
                    const chosen = decks.find((d) => d.id === id);
                    if (chosen) selectRoomDeck(chosen);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-black/50 border border-amber-500/35 text-xs text-amber-50"
                >
                  {decks.map((d) => (
                    <option key={d.id} value={d.id} className="bg-[#16100d]">
                      {d.isStarter ? `[Mẫu] ${d.name}` : d.name} ({d.mainDeck.length} lá)
                    </option>
                  ))}
                </select>
              </div>

              <button
                onClick={() => toggleReady(!(me?.ready ?? false))}
                className={`w-full py-3 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer transition ${
                  me?.ready
                    ? 'bg-stone-700 hover:bg-stone-600 text-amber-100'
                    : 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-lg'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                {me?.ready ? 'Hủy Sẵn Sàng' : 'Sẵn Sàng Đấu!'}
              </button>
            </div>
          </div>

          {/* Room Chat */}
          <div className="p-5 rounded-2xl bg-[#16100d]/95 border border-amber-500/30 flex flex-col h-80">
            <h2 className="text-sm font-bold text-amber-200 mb-3">Trò Chuyện Phòng Chờ</h2>
            <div className="flex-1 overflow-y-auto space-y-2 pr-1 text-xs">
              {chatMessages.length === 0 ? (
                <p className="text-amber-200/40 text-center py-8">Hãy gửi lời chào đến đối thủ!</p>
              ) : (
                chatMessages.map((m, idx) => (
                  <div key={idx} className="p-2 rounded-lg bg-black/35 border border-amber-500/15">
                    <span className="font-bold text-amber-300">{m.senderName}: </span>
                    <span className="text-amber-50">{m.message}</span>
                  </div>
                ))
              )}
            </div>
            <div className="mt-3 flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSendChat()}
                placeholder="Nhắn tin..."
                className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-amber-500/30 text-xs text-amber-50"
              />
              <button
                onClick={handleSendChat}
                className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-stone-950 cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
