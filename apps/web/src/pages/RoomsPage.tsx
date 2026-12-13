import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { io, type Socket } from 'socket.io-client';
import {
  ArrowLeft,
  Globe,
  KeyRound,
  Lock,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  Swords,
  Users,
} from 'lucide-react';
import type { ClientToServerEvents, PublicRoomSummary, ServerToClientEvents } from '@dvht/shared-engine';
import { DongSonBackdrop } from '../components/DongSonBackdrop';
import { useAuthStore } from '../stores/authStore';
import { getServerUrl } from '../utils/serverUrl';

type FilterTab = 'ALL' | 'WAITING' | 'PUBLIC' | 'PRIVATE';

export function RoomsPage() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [rooms, setRooms] = useState<PublicRoomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterTab>('ALL');
  const [createIsPublic, setCreateIsPublic] = useState(true);
  const [joinCode, setJoinCode] = useState('');
  const [promptPrivateRoomId, setPromptPrivateRoomId] = useState<string | null>(null);
  const [privateCodeInput, setPrivateCodeInput] = useState('');

  const fetchRooms = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${getServerUrl()}/api/rooms`);
      if (!res.ok) throw new Error('HTTP error');
      const data = (await res.json()) as { rooms?: PublicRoomSummary[] };
      setRooms(Array.isArray(data.rooms) ? data.rooms : []);
    } catch {
      setError('Chưa kết nối được máy chủ PvP (nếu server Render Free đang ngủ, vui lòng đợi ~30–50 giây rồi bấm Làm mới).');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchRooms();

    const sock: Socket<ServerToClientEvents, ClientToServerEvents> = io(getServerUrl(), {
      transports: ['polling', 'websocket'],
    });
    sock.on('connect', () => {
      setError(null);
      sock.emit('room:list_request');
    });
    sock.on('rooms:updated', (list) => {
      setRooms(list);
      setLoading(false);
    });
    return () => {
      sock.disconnect();
    };
  }, []);

  const filteredRooms = useMemo(() => {
    return rooms.filter((r) => {
      if (filter === 'WAITING') return r.status === 'WAITING' && r.playerCount < r.maxPlayers;
      if (filter === 'PUBLIC') return r.isPublic;
      if (filter === 'PRIVATE') return !r.isPublic;
      return true;
    });
  }, [rooms, filter]);

  const handleJoinByCode = () => {
    const clean = joinCode.trim().toUpperCase();
    if (clean.length < 4) return;
    navigate(`/room/${clean}`);
  };

  const handleJoinPrivateRoom = (roomId: string) => {
    const clean = privateCodeInput.trim().toUpperCase();
    if (clean.length < 4) return;
    navigate(`/room/${clean}`, { state: { expectedRoomId: roomId } });
  };

  return (
    <div className="relative min-h-screen flex flex-col px-4 py-6">
      <DongSonBackdrop />

      <div className="relative z-10 w-full max-w-5xl mx-auto space-y-5">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate('/')}
              className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" /> Trang Chủ
            </button>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-amber-200">
                Danh Sách Phòng Đấu PvP
              </h1>
              <p className="text-xs text-amber-100/65">
                Hiển thị tất cả phòng Công Khai (vào thẳng) và phòng Riêng Tư (cần nhập đúng mã)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {user && (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-xs font-semibold text-emerald-200">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                {user.displayName} (@{user.username})
              </span>
            )}
            <button
              onClick={() => void fetchRooms()}
              className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-amber-500/25 text-xs font-semibold text-amber-200 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Làm Mới
            </button>
          </div>
        </header>

        {/* Create Room & Direct Code Join Bar */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-2xl bg-[#16100d]/95 border border-amber-500/30 shadow-xl">
          <div className="space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-amber-300">Tạo Phòng Mới</div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCreateIsPublic(true)}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border cursor-pointer transition ${
                  createIsPublic
                    ? 'bg-emerald-600/25 border-emerald-400 text-emerald-200'
                    : 'bg-black/40 border-amber-500/20 text-amber-200/65'
                }`}
              >
                <Globe className="w-3.5 h-3.5" /> Công Khai
              </button>
              <button
                type="button"
                onClick={() => setCreateIsPublic(false)}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border cursor-pointer transition ${
                  !createIsPublic
                    ? 'bg-rose-600/25 border-rose-400 text-rose-200'
                    : 'bg-black/40 border-amber-500/20 text-amber-200/65'
                }`}
              >
                <Lock className="w-3.5 h-3.5" /> Riêng Tư
              </button>
              <button
                onClick={() => navigate(`/room/NEW?public=${createIsPublic ? '1' : '0'}`)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-rose-700 to-amber-700 hover:from-rose-600 hover:to-amber-600 text-amber-50 font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow shrink-0"
              >
                <PlusCircle className="w-4 h-4" /> Tạo Phòng
              </button>
            </div>
            <p className="text-[11px] text-amber-100/60">
              {createIsPublic
                ? 'Phòng Công Khai: mọi người thấy trong danh sách và có thể bấm vào đấu ngay.'
                : 'Phòng Riêng Tư: vẫn hiện trong danh sách nhưng ẩn mã, phải nhập đúng mã 6 ký tự mới vào được.'}
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-amber-300">Vào Nhanh Bằng Mã Phòng</div>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={6}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                onKeyDown={(e) => e.key === 'Enter' && handleJoinByCode()}
                placeholder="Nhập mã phòng 6 ký tự..."
                className="flex-1 min-w-0 px-3.5 py-2 rounded-xl bg-black/50 border border-amber-500/30 text-sm font-mono uppercase tracking-widest text-amber-100 placeholder-amber-200/35 focus:outline-none focus:border-amber-400"
              />
              <button
                onClick={handleJoinByCode}
                disabled={joinCode.trim().length < 4}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-stone-950 font-bold text-xs cursor-pointer"
              >
                Vào Phòng
              </button>
            </div>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-500/50 text-xs text-rose-200 font-semibold">
            {error}
          </div>
        )}

        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'ALL', label: `Tất Cả (${rooms.length})` },
              {
                id: 'WAITING',
                label: `Đang Chờ (${rooms.filter((r) => r.status === 'WAITING' && r.playerCount < r.maxPlayers).length})`,
              },
              { id: 'PUBLIC', label: `Công Khai (${rooms.filter((r) => r.isPublic).length})` },
              { id: 'PRIVATE', label: `Riêng Tư (${rooms.filter((r) => !r.isPublic).length})` },
            ] as { id: FilterTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setFilter(t.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition ${
                filter === t.id
                  ? 'bg-amber-500 text-stone-950 shadow'
                  : 'bg-[#16100d] hover:bg-stone-800 border border-amber-500/20 text-amber-200/80'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Rooms List */}
        {filteredRooms.length === 0 ? (
          <div className="p-10 rounded-2xl bg-[#16100d]/85 border border-amber-500/20 text-center space-y-3">
            <Users className="w-10 h-10 text-amber-400/40 mx-auto" />
            <div className="text-sm font-bold text-amber-200/80">Chưa có phòng nào đang hoạt động</div>
            <p className="text-xs text-amber-100/55">
              Hãy bấm <strong>Tạo Phòng</strong> ở trên để mở sảnh đấu Công Khai hoặc Riêng Tư mới!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredRooms.map((room) => {
              const isJoinable = room.status === 'WAITING' && room.playerCount < room.maxPlayers;
              const isPrompting = promptPrivateRoomId === room.roomId;

              return (
                <div
                  key={room.roomId}
                  className={`p-4 rounded-2xl bg-[#16100d]/95 border shadow-lg space-y-3 ${
                    room.isPublic ? 'border-emerald-500/35' : 'border-rose-500/35'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {room.isPublic ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-[11px] font-bold text-emerald-300">
                            <Globe className="w-3 h-3" /> Công Khai
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-500/20 border border-rose-400/40 text-[11px] font-bold text-rose-300">
                            <Lock className="w-3 h-3" /> Riêng Tư
                          </span>
                        )}

                        <span className="px-2 py-0.5 rounded-lg bg-black/50 border border-amber-500/25 font-mono text-[11px] text-amber-200">
                          {room.isPublic && room.roomCode ? `Mã: ${room.roomCode}` : 'Mã: ••••••'}
                        </span>
                      </div>

                      <div className="text-sm font-bold text-amber-100 flex flex-wrap items-center gap-1.5 pt-1">
                        <span>Chủ phòng: {room.hostName}</span>
                        {room.hostUsername ? (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-mono text-emerald-300">
                            @{room.hostUsername}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-stone-800 text-[10px] text-amber-200/60">
                            Khách
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0 space-y-1">
                      <div
                        className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${
                          room.status === 'IN_GAME'
                            ? 'bg-amber-500/20 text-amber-300'
                            : isJoinable
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-stone-800 text-stone-300'
                        }`}
                      >
                        {room.status === 'IN_GAME'
                          ? 'Đang Đấu'
                          : room.status === 'FINISHED'
                            ? 'Vừa Kết Thúc'
                            : isJoinable
                              ? 'Đang Chờ'
                              : 'Đủ Người'}
                      </div>
                      <div className="text-xs font-mono text-amber-200/75">
                        {room.playerCount}/{room.maxPlayers} người
                      </div>
                    </div>
                  </div>

                  {isJoinable ? (
                    room.isPublic && room.roomCode ? (
                      <button
                        onClick={() => navigate(`/room/${room.roomCode}`)}
                        className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow"
                      >
                        <Swords className="w-4 h-4" /> Vào Phòng Đấu Ngay
                      </button>
                    ) : isPrompting ? (
                      <div className="flex gap-2 pt-1">
                        <input
                          type="text"
                          maxLength={6}
                          autoFocus
                          value={privateCodeInput}
                          onChange={(e) => setPrivateCodeInput(e.target.value.toUpperCase())}
                          onKeyDown={(e) => e.key === 'Enter' && handleJoinPrivateRoom(room.roomId)}
                          placeholder="Nhập đúng mã phòng..."
                          className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-black/60 border border-rose-400/50 text-xs font-mono uppercase tracking-widest text-amber-100 focus:outline-none"
                        />
                        <button
                          onClick={() => handleJoinPrivateRoom(room.roomId)}
                          disabled={privateCodeInput.trim().length < 4}
                          className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white font-bold text-xs cursor-pointer"
                        >
                          Xác Nhận
                        </button>
                        <button
                          onClick={() => {
                            setPromptPrivateRoomId(null);
                            setPrivateCodeInput('');
                          }}
                          className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-amber-200 text-xs cursor-pointer"
                        >
                          Hủy
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => {
                          setPromptPrivateRoomId(room.roomId);
                          setPrivateCodeInput('');
                        }}
                        className="w-full py-2.5 rounded-xl bg-rose-900/60 hover:bg-rose-800/80 border border-rose-500/45 text-rose-100 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <KeyRound className="w-4 h-4" /> Nhập Mã Để Vào Phòng Riêng Tư
                      </button>
                    )
                  ) : (
                    <div className="w-full py-2 rounded-xl bg-black/35 border border-amber-500/15 text-center text-xs text-amber-200/55 font-semibold">
                      {room.status === 'IN_GAME' ? 'Trận đấu đang diễn ra' : 'Phòng đã đầy'}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
