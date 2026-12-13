import { useState } from 'react';
import { BookOpen, Compass, Flame, MousePointerClick, Shield, Sparkles, Swords, X } from 'lucide-react';

type GuideTab = 'basics' | 'controls' | 'combat' | 'tips';

const TABS: { id: GuideTab; label: string }[] = [
  { id: 'basics', label: '1. Luật Cơ Bản' },
  { id: 'controls', label: '2. Cách Thao Tác' },
  { id: 'combat', label: '3. Ngũ Hành & Giao Tranh' },
  { id: 'tips', label: '4. Huyền Giới & Mẹo' },
];

export function HowToPlayModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<GuideTab>('basics');

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl bg-[#16100d] border border-amber-500/45 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-black/45 border-b border-amber-500/25 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-amber-200">Hướng Dẫn Cho Người Mới Chơi</h2>
              <p className="text-xs text-amber-200/65">Nắm luật trong 1 phút để làm chủ bàn đấu Đại Việt Huyền Tích</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-amber-200 cursor-pointer"
            title="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 pb-2 bg-black/25 border-b border-amber-500/15 flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                tab === t.id
                  ? 'bg-amber-500 text-stone-950 shadow'
                  : 'bg-stone-900/80 hover:bg-stone-800 text-amber-200/80 border border-amber-500/20'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm text-amber-100/90 leading-relaxed">
          {tab === 'basics' && (
            <>
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-400/30 space-y-1.5">
                <h3 className="text-base font-bold text-amber-200 flex items-center gap-2">
                  <Swords className="w-4 h-4 text-amber-400" /> Mục Tiêu Trận Đấu
                </h3>
                <p className="text-xs sm:text-sm text-amber-100/85">
                  Mỗi kỳ thủ khởi đầu với <strong>8.000 LP</strong> và <strong>5 lá trên tay</strong>. Hãy triệu hồi Nhân Vật, kết hợp Phép &amp; Bẫy để đưa LP đối thủ về <strong>0</strong> (hoặc khiến đối thủ hết bài trong Bộ để rút).
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-black/40 border border-amber-500/25 space-y-1.5">
                  <div className="font-bold text-amber-300 text-xs uppercase tracking-wider">1. Nhân Vật (5 ô giữa)</div>
                  <ul className="text-xs space-y-1 text-amber-100/80 list-disc pl-4">
                    <li><strong>1–4★:</strong> Triệu hồi trực tiếp.</li>
                    <li><strong>5–6★:</strong> Cần hiến tế <strong>1</strong> quân trên sân.</li>
                    <li><strong>7★+:</strong> Cần hiến tế <strong>2</strong> quân trên sân.</li>
                    <li>Mỗi lượt được <strong>1 lần Triệu Hồi Thường</strong> (hoặc Đặt Úp Thủ).</li>
                  </ul>
                </div>

                <div className="p-3.5 rounded-xl bg-black/40 border border-emerald-500/25 space-y-1.5">
                  <div className="font-bold text-emerald-300 text-xs uppercase tracking-wider">2. Lá Phép (Cánh Phép/Bẫy)</div>
                  <ul className="text-xs space-y-1 text-amber-100/80 list-disc pl-4">
                    <li><strong>Thường / Trang Bị / Trận Đồ / Vĩnh Cửu:</strong> Kích hoạt trực tiếp trong Pha Chính để nhận hiệu ứng ngay.</li>
                    <li><strong>Phép Tức Thời:</strong> Có thể kích ngay hoặc <strong>Đặt Úp</strong> để phản công trong lượt địch.</li>
                  </ul>
                </div>

                <div className="p-3.5 rounded-xl bg-black/40 border border-rose-500/25 space-y-1.5">
                  <div className="font-bold text-rose-300 text-xs uppercase tracking-wider">3. Lá Bẫy (Đặt Úp)</div>
                  <ul className="text-xs space-y-1 text-amber-100/80 list-disc pl-4">
                    <li>Luôn <strong>Đặt Úp</strong> xuống ô Phép/Bẫy trước.</li>
                    <li>Chờ đối thủ tấn công hoặc ra bài để lật kích hoạt tạo <strong>Chuỗi Phản Kích</strong> (lá kích sau giải quyết trước).</li>
                  </ul>
                </div>
              </div>
            </>
          )}

          {tab === 'controls' && (
            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-black/40 border border-amber-500/25 flex items-start gap-3">
                <MousePointerClick className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs sm:text-sm">
                  <div className="font-bold text-amber-200">Xem thông tin lá bài</div>
                  <p className="text-amber-100/80">
                    <strong>Click vào bất kỳ lá bài nào</strong> (trên tay hoặc trên sân) để ghim bảng chi tiết bên trái và cuộn đọc toàn bộ hiệu ứng. Click lại lần nữa hoặc nhấn <kbd className="px-1.5 py-0.5 rounded bg-stone-800 border border-amber-500/30 text-[11px]">Esc</kbd> để bỏ ghim.
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-black/40 border border-emerald-500/25 flex items-start gap-3">
                <Sparkles className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs sm:text-sm">
                  <div className="font-bold text-emerald-200">Triệu hồi &amp; Kích hoạt Phép / Bẫy</div>
                  <p className="text-amber-100/80">
                    Click vào lá bài trên tay → chọn nút hành động ngay phía trên hàng bài (<em>Triệu Hồi Công</em>, <em>Đặt Úp Thủ</em>, <em>Kích Hoạt Phép</em> hoặc <em>Đặt Úp Bẫy</em>).
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-black/40 border border-rose-500/25 flex items-start gap-3">
                <Swords className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs sm:text-sm">
                  <div className="font-bold text-rose-200">Kéo mũi tên để Tấn Công (từ Lượt 2)</div>
                  <p className="text-amber-100/80">
                    Nhấn giữ Nhân Vật của bạn rồi <strong>kéo mũi tên đỏ</strong> thả vào quân địch (hoặc thả vào <strong>thanh LP đối thủ / nút Đánh Trực Tiếp</strong> khi địch trống sân). Nếu quân của bạn đang nằm ngang (thế Thủ) từ lượt trước, kéo vào địch sẽ tự dựng đứng sang thế Công và tấn công luôn!
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-black/40 border border-sky-500/25 flex items-start gap-3">
                <Shield className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs sm:text-sm">
                  <div className="font-bold text-sky-200">Kéo xuống để Đổi sang Thế Thủ &amp; Phím tắt</div>
                  <p className="text-amber-100/80">
                    Với Nhân Vật đang ở tư thế Công (ra sân từ lượt trước và chưa đánh lượt này), <strong>kéo mũi tên xanh xuống dưới</strong> rồi thả tay để xoay ngang sang thế Thủ. Phím <kbd className="px-1.5 py-0.5 rounded bg-stone-800 border border-amber-500/30 text-[11px]">Space</kbd> giúp bỏ qua nhanh cơ hội phản kích.
                  </p>
                </div>
              </div>
            </div>
          )}

          {tab === 'combat' && (
            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-gradient-to-r from-amber-950/60 to-rose-950/50 border border-amber-400/35 space-y-2">
                <h3 className="text-base font-bold text-amber-200 flex items-center gap-2">
                  <Flame className="w-4 h-4 text-amber-400" /> Vòng Tương Khắc Ngũ Hành &amp; Thần – Ma
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm">
                  <div className="p-3 rounded-lg bg-black/40 border border-amber-500/20">
                    <div className="font-bold text-amber-300 mb-1">Ngũ Hành khắc chế (+200 ATK)</div>
                    <p className="text-amber-100/85 font-semibold">
                      Kim → Mộc → Thổ → Thủy → Hỏa → Kim
                    </p>
                    <p className="text-[11px] text-amber-200/65 mt-1">
                      Khi tấn công đối thủ thuộc hệ bị khắc, quân bạn được cộng thêm +200 ATK trong giao tranh.
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-black/40 border border-purple-500/25">
                    <div className="font-bold text-purple-300 mb-1">Thần ↔ Ma đối đầu (+300 ATK)</div>
                    <p className="text-amber-100/85">
                      Khi hệ <strong>Thần</strong> và <strong>Ma</strong> tấn công lẫn nhau, phe chủ động tấn công được cộng <strong>+300 ATK</strong>.
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-black/40 border border-amber-500/25 space-y-2 text-xs sm:text-sm">
                <h3 className="font-bold text-amber-200">Quy Tắc Giao Tranh ATK / DEF</h3>
                <ul className="space-y-1.5 list-disc pl-5 text-amber-100/85">
                  <li>
                    <strong>Đánh quân Thế Công (đứng dọc):</strong> So sánh <strong>ATK mình vs ATK địch</strong>. Cao hơn thì tiêu diệt địch và trừ chênh lệch vào LP đối thủ; bằng nhau thì cả hai cùng xuống Âm Phủ.
                  </li>
                  <li>
                    <strong>Đánh quân Thế Thủ (nằm ngang):</strong> So sánh <strong>ATK mình vs DEF địch</strong>. Cao hơn thì tiêu diệt quân địch (không mất LP trừ khi có kỹ năng <em>Xuyên Thủ</em>); thấp hơn thì bạn mất LP bằng phần chênh lệch.
                  </li>
                  <li>
                    <strong>Địch không có nhân vật trên sân:</strong> Đánh trực tiếp toàn bộ ATK vào LP đối thủ.
                  </li>
                </ul>
              </div>
            </div>
          )}

          {tab === 'tips' && (
            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-purple-950/35 border border-purple-400/35 space-y-1.5">
                <h3 className="text-base font-bold text-purple-200 flex items-center gap-2">
                  <Compass className="w-4 h-4 text-purple-300" /> Huyền Giới (Bộ Phụ / Extra Deck)
                </h3>
                <p className="text-xs sm:text-sm text-amber-100/85">
                  Chứa các quân chủ lực cực mạnh như <em>Rồng Vàng Thăng Long</em>, <em>Hợp Thể Lạc Hồng</em>, <em>Tứ Đại Yêu Thần</em>. Dùng lá Phép <strong>Hợp Bích Huyền Tích</strong> hoặc thỏa điều kiện dung hợp để triệu hồi lên sân.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-black/40 border border-amber-500/25 space-y-2 text-xs sm:text-sm">
                <h3 className="font-bold text-amber-200">4 Mẹo Nhanh Cho Tân Thủ</h3>
                <ol className="space-y-2 list-decimal pl-5 text-amber-100/85">
                  <li>
                    <strong>Lượt 1 chưa thể tấn công:</strong> Hãy ưu tiên gọi quân có chỉ số <strong>DEF</strong> cao ở thế Thủ (nằm ngang) và đặt úp 1–2 lá Bẫy để phòng thủ.
                  </li>
                  <li>
                    <strong>Thử bộ bài trước ở chế độ Đấu Với Máy:</strong> Chế độ <em>Đấu Thử Với Máy</em> chạy ngay trên trình duyệt, rất thích hợp để làm quen thao tác kéo đánh và combo.
                  </li>
                  <li>
                    <strong>Giấu bài bằng Phép Tức Thời &amp; Bẫy:</strong> Đặt úp xuống cánh phải ở Pha Chính, đợi đối thủ dốc quân đánh rồi kích hoạt phản công bất ngờ.
                  </li>
                  <li>
                    <strong>Xây bộ bài 40 lá gọn và cân bằng:</strong> Tại <em>Xưởng Tạo Bộ Bài</em>, giữ khoảng 20–24 Nhân Vật (nhiều quân 1–4★ để ra sân sớm) + 16–20 Phép/Bẫy hỗ trợ.
                  </li>
                </ol>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-black/45 border-t border-amber-500/20 flex items-center justify-between text-xs">
          <span className="text-amber-200/60">Bạn có thể mở lại hướng dẫn bất kỳ lúc nào qua nút ? trên bàn đấu.</span>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-stone-950 font-bold cursor-pointer"
          >
            Đã Hiểu, Vào Trận Thôi!
          </button>
        </div>
      </div>
    </div>
  );
}
