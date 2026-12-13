import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bot, Layers, PlusCircle, Swords, Users } from 'lucide-react';
import { ALL_OFFICIAL_CARDS } from '@dvht/shared-engine';
import { DongSonBackdrop } from '../components/DongSonBackdrop';
import { useDeckStore } from '../stores/deckStore';

export function HomePage() {
  const navigate = useNavigate();
  const { getAllDecks, activeDeckId, setActiveDeckId } = useDeckStore();
  const decks = getAllDecks();

  const [displayName, setDisplayName] = useState(
    () => sessionStorage.getItem('dvht_display_name') || 'Kỳ Thủ Đại Việt',
  );
  const [joinCode, setJoinCode] = useState('');

  const saveName = (name: string) => {
    const clean = name.trim() || 'Kỳ Thủ Đại Việt';
    sessionStorage.setItem('dvht_display_name', clean);
    return clean;
  };

  const handleCreateRoom = () => {
    saveName(displayName);
    navigate('/room/NEW');
  };

  const handleJoinRoom = () => {
    const code = joinCode.trim().toUpperCase();
    if (code.length < 4) return;
    saveName(displayName);
    navigate(`/room/${code}`);
  };

  return (
    <div className="relative min-h-screen flex flex-col items-center justify-center px-4 py-10">
      <DongSonBackdrop />

      <div className="relative z-10 w-full max-w-5xl space-y-8">
        {/* Hero Header */}
        <header className="text-center space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/35 text-xs font-semibold text-amber-300 tracking-wider uppercase">
            <span>Mở khóa sẵn 100% — {ALL_OFFICIAL_CARDS.length} Lá Bài Huyền Sử Việt Nam</span>
          </div>
          <h1 className="font-display text-4xl sm:text-6xl font-black tracking-wide text-transparent bg-clip-text bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 drop-shadow-[0_2px_12px_rgba(245,158,11,0.3)]">
            ĐẠI VIỆT HUYỀN TÍCH
          </h1>
          <p className="max-w-2xl mx-auto text-sm sm:text-base text-amber-100/75">
            Game thẻ bài chiến thuật đối kháng thời gian thực — nơi Tứ Bất Tử, Danh Tướng Đông A, Văn Học Dân Gian và Bách Quỷ Yêu Ma giao tranh theo luật Ngũ Hành &amp; Chuỗi Phản Kích.
          </p>
        </header>

        {/* Player Identity & Active Deck Quick Bar */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-2xl bg-[#16100d]/90 border border-amber-500/25 backdrop-blur-md shadow-2xl">
          <div>
            <label className="block text-xs font-semibold text-amber-300/90 mb-1.5 uppercase tracking-wider">
              Tên Kỳ Thủ Hiển Thị
            </label>
            <input
              type="text"
              maxLength={24}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Nhập tên của bạn..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-amber-500/30 text-amber-50 placeholder-amber-200/35 focus:outline-none focus:border-amber-400"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-amber-300/90 mb-1.5 uppercase tracking-wider">
              Bộ Bài Đang Chọn
            </label>
            <select
              value={activeDeckId}
              onChange={(e) => setActiveDeckId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-amber-500/30 text-amber-50 focus:outline-none focus:border-amber-400"
            >
              {decks.map((d) => (
                <option key={d.id} value={d.id} className="bg-[#16100d]">
                  {d.isStarter ? `[Mẫu] ${d.name}` : `[Cá nhân] ${d.name}`} ({d.mainDeck.length} lá)
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 3 Primary Actions */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Card 1: PvP Online */}
          <div className="flex flex-col justify-between p-6 rounded-2xl bg-gradient-to-b from-[#24130f]/95 to-[#120b09]/95 border border-rose-500/35 shadow-xl hover:border-rose-400/60 transition">
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-rose-500/20 border border-rose-400/40 flex items-center justify-center text-rose-300">
                <Users className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-bold text-amber-100">Đấu PvP Với Bạn Bè</h2>
              <p className="text-xs text-amber-100/65 leading-relaxed">
                Tạo phòng lấy mã 6 ký tự hoặc gửi link mời trực tiếp. Server xác thực chống soi bài đối thủ.
              </p>
            </div>

            <div className="mt-5 space-y-2.5">
              <button
                onClick={handleCreateRoom}
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-rose-700 to-amber-700 hover:from-rose-600 hover:to-amber-600 text-amber-50 font-bold text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer transition"
              >
                <PlusCircle className="w-4 h-4" />
                Tạo Phòng Mới
              </button>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={6}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  onKeyDown={(e) => e.key === 'Enter' && handleJoinRoom()}
                  placeholder="Mã phòng..."
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-black/50 border border-amber-500/30 text-sm font-mono uppercase tracking-widest text-amber-100 placeholder-amber-200/35 focus:outline-none focus:border-amber-400"
                />
                <button
                  onClick={handleJoinRoom}
                  disabled={joinCode.trim().length < 4}
                  className="px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 border border-amber-400/40 text-amber-200 font-semibold text-sm cursor-pointer transition"
                >
                  Vào
                </button>
              </div>
            </div>
          </div>

          {/* Card 2: Deck Builder */}
          <div className="flex flex-col justify-between p-6 rounded-2xl bg-gradient-to-b from-[#1f180e]/95 to-[#120e09]/95 border border-amber-500/40 shadow-xl hover:border-amber-400/70 transition">
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300">
                <Layers className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-bold text-amber-100">Xưởng Tạo Bộ Bài</h2>
              <p className="text-xs text-amber-100/65 leading-relaxed">
                Tự do sáng tạo, chỉnh sửa và lưu nhiều bộ bài từ toàn bộ 143 lá. Hỗ trợ chia sẻ mã bộ bài Base64.
              </p>
            </div>

            <button
              onClick={() => navigate('/deck-builder')}
              className="mt-5 w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-600 to-yellow-600 hover:from-amber-500 hover:to-yellow-500 text-stone-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer transition"
            >
              <Layers className="w-4 h-4" />
              Mở Xưởng Xếp Bài
            </button>
          </div>

          {/* Card 3: Solo Test AI */}
          <div className="flex flex-col justify-between p-6 rounded-2xl bg-gradient-to-b from-[#0e1f1c]/95 to-[#091210]/95 border border-emerald-500/35 shadow-xl hover:border-emerald-400/60 transition">
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300">
                <Bot className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-bold text-amber-100">Đấu Thử Với Máy</h2>
              <p className="text-xs text-amber-100/65 leading-relaxed">
                Thử nghiệm ngay bộ bài bạn vừa xếp với Bot AI trên trình duyệt không cần chờ bạn online.
              </p>
            </div>

            <button
              onClick={() => {
                saveName(displayName);
                navigate('/solo');
              }}
              className="mt-5 w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-600 hover:to-teal-600 text-emerald-50 font-bold text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer transition"
            >
              <Swords className="w-4 h-4" />
              Vào Trận Đấu Thử
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
