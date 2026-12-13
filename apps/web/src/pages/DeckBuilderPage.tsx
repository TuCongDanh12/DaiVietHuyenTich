import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Download,
  LogIn,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  ALL_OFFICIAL_CARDS,
  getCardDef,
  validateDeck,
  type Alignment,
  type CardDefinition,
  type ElementType,
} from '@dvht/shared-engine';
import { DongSonBackdrop } from '../components/DongSonBackdrop';
import { CardFrame3D } from '../components/card/CardFrame3D';
import { CardInspector } from '../components/card/CardInspector';
import { AuthModal } from '../components/modals/AuthModal';
import { useAuthStore } from '../stores/authStore';
import { encodeDeckBase64, useDeckStore } from '../stores/deckStore';
import { ELEMENT_LABELS } from '../utils/cardHelpers';

type TypeFilter = 'ALL' | 'CHARACTER' | 'EXTRA_CHARACTER' | 'SPELL_NORMAL' | 'EQUIP' | 'TRAP' | 'FIELD';
type StarFilter = 'ALL' | '1-4' | '5-6' | '7+';

export function DeckBuilderPage() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const {
    getAllDecks,
    getActiveDeck,
    setActiveDeckId,
    createBlankDeck,
    cloneDeck,
    updateDeck,
    deleteDeck,
    importDeckFromBase64,
    syncStatus,
  } = useDeckStore();

  const [authOpen, setAuthOpen] = useState(false);

  const allDecks = getAllDecks();
  const activeDeck = getActiveDeck();

  const [inspectedCard, setInspectedCard] = useState<CardDefinition | null>(ALL_OFFICIAL_CARDS[0] ?? null);
  const [searchText, setSearchText] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [elementFilter, setElementFilter] = useState<ElementType | 'ALL'>('ALL');
  const [alignmentFilter, setAlignmentFilter] = useState<Alignment | 'ALL'>('ALL');
  const [starFilter, setStarFilter] = useState<StarFilter>('ALL');

  const [importCode, setImportCode] = useState('');
  const [showImportBox, setShowImportBox] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const validation = useMemo(
    () => validateDeck(activeDeck.mainDeck, activeDeck.extraDeck),
    [activeDeck.mainDeck, activeDeck.extraDeck],
  );

  // Copy counts per cardId in current deck
  const copyCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const id of activeDeck.mainDeck) map.set(id, (map.get(id) ?? 0) + 1);
    for (const id of activeDeck.extraDeck) map.set(id, (map.get(id) ?? 0) + 1);
    return map;
  }, [activeDeck.mainDeck, activeDeck.extraDeck]);

  // Deck composition stats
  const deckStats = useMemo(() => {
    let chars = 0;
    let spells = 0;
    let traps = 0;
    let lv14 = 0;
    let lv56 = 0;
    let lv7plus = 0;
    for (const id of activeDeck.mainDeck) {
      const d = getCardDef(id);
      if (!d) continue;
      if (d.category === 'CHARACTER') {
        chars++;
        const lv = d.level ?? 0;
        if (lv <= 4) lv14++;
        else if (lv <= 6) lv56++;
        else lv7plus++;
      } else if (d.category === 'SPELL') spells++;
      else if (d.category === 'TRAP') traps++;
    }
    return { chars, spells, traps, lv14, lv56, lv7plus };
  }, [activeDeck.mainDeck]);

  const filteredLibrary = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return ALL_OFFICIAL_CARDS.filter((c) => {
      if (q && !c.name.toLowerCase().includes(q) && !c.effectText.toLowerCase().includes(q) && !c.id.toLowerCase().includes(q)) {
        return false;
      }
      if (typeFilter === 'CHARACTER' && c.category !== 'CHARACTER') return false;
      if (typeFilter === 'EXTRA_CHARACTER' && c.category !== 'EXTRA_CHARACTER') return false;
      if (typeFilter === 'SPELL_NORMAL' && !(c.category === 'SPELL' && c.subType !== 'EQUIP' && c.subType !== 'FIELD')) return false;
      if (typeFilter === 'EQUIP' && !(c.category === 'SPELL' && c.subType === 'EQUIP')) return false;
      if (typeFilter === 'FIELD' && !(c.category === 'SPELL' && c.subType === 'FIELD')) return false;
      if (typeFilter === 'TRAP' && c.category !== 'TRAP') return false;

      if (elementFilter !== 'ALL' && c.element !== elementFilter) return false;
      if (alignmentFilter !== 'ALL' && c.alignment !== alignmentFilter) return false;

      if (starFilter !== 'ALL') {
        if (c.level === undefined) return false;
        if (starFilter === '1-4' && c.level > 4) return false;
        if (starFilter === '5-6' && (c.level < 5 || c.level > 6)) return false;
        if (starFilter === '7+' && c.level < 7) return false;
      }
      return true;
    });
  }, [searchText, typeFilter, elementFilter, alignmentFilter, starFilter]);

  const notify = (msg: string) => {
    setFeedbackMsg(msg);
    setTimeout(() => setFeedbackMsg(null), 2500);
  };

  const ensureEditableDeck = () => {
    if (!activeDeck.isStarter) return activeDeck;
    const cloned = cloneDeck(activeDeck.id);
    notify(`Đã nhân bản "${activeDeck.name}" để chỉnh sửa.`);
    return cloned;
  };

  const handleAddCard = (card: CardDefinition) => {
    const targetDeck = ensureEditableDeck();
    const curCount = copyCountMap.get(card.id) ?? 0;
    if (curCount >= card.maxCopies) {
      notify(`"${card.name}" đã đạt giới hạn tối đa ${card.maxCopies} bản.`);
      return;
    }

    if (card.category === 'EXTRA_CHARACTER') {
      if (targetDeck.extraDeck.length >= 15) {
        notify('Huyền Giới tối đa 15 lá.');
        return;
      }
      updateDeck(targetDeck.id, { extraDeck: [...targetDeck.extraDeck, card.id] });
    } else {
      if (targetDeck.mainDeck.length >= 60) {
        notify('Chính Bộ tối đa 60 lá.');
        return;
      }
      updateDeck(targetDeck.id, { mainDeck: [...targetDeck.mainDeck, card.id] });
    }
  };

  const handleRemoveCard = (cardId: string, isExtra: boolean) => {
    const targetDeck = ensureEditableDeck();
    if (isExtra) {
      const idx = targetDeck.extraDeck.indexOf(cardId);
      if (idx !== -1) {
        const next = [...targetDeck.extraDeck];
        next.splice(idx, 1);
        updateDeck(targetDeck.id, { extraDeck: next });
      }
    } else {
      const idx = targetDeck.mainDeck.indexOf(cardId);
      if (idx !== -1) {
        const next = [...targetDeck.mainDeck];
        next.splice(idx, 1);
        updateDeck(targetDeck.id, { mainDeck: next });
      }
    }
  };

  const handleExportBase64 = async () => {
    const code = encodeDeckBase64(activeDeck);
    try {
      await navigator.clipboard.writeText(code);
      notify('Đã sao chép mã bộ bài (Base64) vào clipboard!');
    } catch {
      notify('Không thể tự copy — hãy sao chép từ ô nhập.');
    }
  };

  const handleImportBase64 = () => {
    const res = importDeckFromBase64(importCode);
    if (!res.ok) {
      notify(res.error ?? 'Lỗi nhập mã bộ bài.');
      return;
    }
    setImportCode('');
    setShowImportBox(false);
    notify(`Đã nhập bộ bài "${res.deck?.name}"!`);
  };

  const groupedMain = useMemo(() => {
    const counts = new Map<string, number>();
    for (const id of activeDeck.mainDeck) counts.set(id, (counts.get(id) ?? 0) + 1);
    return Array.from(counts.entries());
  }, [activeDeck.mainDeck]);

  const groupedExtra = useMemo(() => {
    const counts = new Map<string, number>();
    for (const id of activeDeck.extraDeck) counts.set(id, (counts.get(id) ?? 0) + 1);
    return Array.from(counts.entries());
  }, [activeDeck.extraDeck]);

  return (
    <div className="relative min-h-screen flex flex-col bg-[#0b0908] text-amber-50">
      <DongSonBackdrop />

      {/* Top Navigation */}
      <header className="relative z-10 flex items-center justify-between px-4 py-2.5 border-b border-amber-500/25 bg-[#130d0a]/95 backdrop-blur">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/')}
            className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Trang Chủ
          </button>
          <h1 className="font-display text-lg font-bold text-amber-200">
            Xưởng Tạo Bộ Bài — 143 Lá Huyền Tích
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {feedbackMsg && (
            <span className="px-3 py-1 rounded-lg bg-amber-500/25 border border-amber-400/50 text-xs font-semibold text-amber-100">
              {feedbackMsg}
            </span>
          )}
          {user ? (
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-xs font-semibold text-emerald-200">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              @{user.username} · {syncStatus === 'syncing' ? 'Đang lưu...' : 'Đã lưu bộ bài'}
            </span>
          ) : (
            <button
              onClick={() => setAuthOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-stone-950 text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" /> Đăng Nhập Để Lưu
            </button>
          )}
          <button
            onClick={() => navigate('/solo')}
            className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs font-bold cursor-pointer"
          >
            Đấu Thử AI Ngay
          </button>
        </div>
      </header>

      {/* 3-Column Layout: 22% / 40% / 38% */}
      <main className="relative z-10 flex-1 grid grid-cols-1 lg:grid-cols-[22%_40%_38%] gap-3 p-3 lg:h-[calc(100vh-53px)] overflow-hidden">
        {/* Column 1: Card Inspector (22%) */}
        <section className="h-full overflow-hidden">
          <CardInspector card={inspectedCard} />
        </section>

        {/* Column 2: My Deck (40%) */}
        <section
          className="h-full flex flex-col gap-2.5 p-3 border border-amber-500/25 rounded-xl bg-[#130e0b]/95 overflow-hidden"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const cardId = e.dataTransfer.getData('text/plain');
            const card = getCardDef(cardId);
            if (card) handleAddCard(card);
          }}
        >
          {/* Deck Selector & Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={activeDeck.id}
              onChange={(e) => setActiveDeckId(e.target.value)}
              className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg bg-black/50 border border-amber-500/35 text-xs font-semibold text-amber-100"
            >
              {allDecks.map((d) => (
                <option key={d.id} value={d.id} className="bg-[#130e0b]">
                  {d.isStarter ? `[Mẫu] ${d.name}` : d.name} ({d.mainDeck.length})
                </option>
              ))}
            </select>

            <button
              onClick={() => createBlankDeck(`Bộ Bài ${allDecks.length + 1}`)}
              title="Tạo bộ bài mới"
              className="p-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                cloneDeck(activeDeck.id);
                notify('Đã nhân bản bộ bài.');
              }}
              title="Nhân bản để chỉnh sửa"
              className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" /> Nhân bản
            </button>
            <button
              onClick={handleExportBase64}
              title="Xuất mã Base64"
              className="p-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-300 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
            </button>
            <button
              onClick={() => setShowImportBox((v) => !v)}
              title="Nhập mã Base64"
              className="p-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-300 cursor-pointer"
            >
              <Download className="w-4 h-4" />
            </button>
            {!activeDeck.isStarter && (
              <button
                onClick={() => deleteDeck(activeDeck.id)}
                title="Xóa bộ bài"
                className="p-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-300 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>

          {!activeDeck.isStarter && (
            <input
              type="text"
              value={activeDeck.name}
              onChange={(e) => updateDeck(activeDeck.id, { name: e.target.value })}
              className="px-2.5 py-1 rounded-lg bg-black/40 border border-amber-500/20 text-xs font-bold text-amber-100 focus:outline-none focus:border-amber-400"
              placeholder="Tên bộ bài..."
            />
          )}

          {showImportBox && (
            <div className="flex gap-2 p-2 rounded-lg bg-black/50 border border-emerald-500/35">
              <input
                type="text"
                value={importCode}
                onChange={(e) => setImportCode(e.target.value)}
                placeholder="Dán mã Base64 bộ bài tại đây..."
                className="flex-1 px-2 py-1 rounded bg-black/60 border border-stone-700 text-xs text-amber-100"
              />
              <button
                onClick={handleImportBase64}
                className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-xs font-bold cursor-pointer"
              >
                Nhập
              </button>
            </div>
          )}

          {/* Validation Status Bar */}
          <div
            className={`px-3 py-1.5 rounded-lg border text-xs flex items-center justify-between ${
              validation.valid
                ? 'bg-emerald-950/50 border-emerald-500/45 text-emerald-300'
                : 'bg-rose-950/50 border-rose-500/45 text-rose-300'
            }`}
          >
            <div className="flex items-center gap-1.5 font-semibold">
              {validation.valid ? (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Bộ bài hợp lệ — Sẵn sàng xuất trận!</span>
                </>
              ) : (
                <>
                  <XCircle className="w-4 h-4 shrink-0" />
                  <span className="truncate">{validation.errors[0]}</span>
                </>
              )}
            </div>
            <span className="font-mono font-bold shrink-0 ml-2">
              {activeDeck.mainDeck.length}/40-60 | EX {activeDeck.extraDeck.length}/15
            </span>
          </div>

          {/* Composition Mini Chart */}
          <div className="grid grid-cols-6 gap-1.5 text-[10px] text-center">
            <div className="p-1.5 rounded bg-orange-950/50 border border-orange-500/30">
              <div className="text-orange-300 font-bold">{deckStats.chars}</div>
              <div className="text-orange-200/70">Nhân vật</div>
            </div>
            <div className="p-1.5 rounded bg-emerald-950/50 border border-emerald-500/30">
              <div className="text-emerald-300 font-bold">{deckStats.spells}</div>
              <div className="text-emerald-200/70">Phép</div>
            </div>
            <div className="p-1.5 rounded bg-rose-950/50 border border-rose-500/30">
              <div className="text-rose-300 font-bold">{deckStats.traps}</div>
              <div className="text-rose-200/70">Bẫy</div>
            </div>
            <div className="p-1.5 rounded bg-black/40 border border-amber-500/20">
              <div className="text-amber-300 font-bold">{deckStats.lv14}</div>
              <div className="text-amber-200/70">1-4★</div>
            </div>
            <div className="p-1.5 rounded bg-black/40 border border-amber-500/20">
              <div className="text-amber-300 font-bold">{deckStats.lv56}</div>
              <div className="text-amber-200/70">5-6★</div>
            </div>
            <div className="p-1.5 rounded bg-black/40 border border-amber-500/20">
              <div className="text-amber-300 font-bold">{deckStats.lv7plus}</div>
              <div className="text-amber-200/70">7★+</div>
            </div>
          </div>

          {/* Deck Cards Grids */}
          <div className="flex-1 overflow-y-auto space-y-3 pr-1">
            <div>
              <div className="flex items-center justify-between text-xs font-bold text-amber-300 mb-1.5">
                <span>Chính Bộ ({activeDeck.mainDeck.length} lá)</span>
                <span className="text-[10px] font-normal text-amber-200/60">Chuột phải để gỡ nhanh</span>
              </div>
              {groupedMain.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-amber-500/25 text-center text-xs text-amber-200/45">
                  Click trái hoặc kéo bài từ kho bên phải để thêm vào Chính Bộ.
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {groupedMain.map(([cardId, count]) => {
                    const card = getCardDef(cardId);
                    if (!card) return null;
                    return (
                      <CardFrame3D
                        key={cardId}
                        card={card}
                        size="xs"
                        badgeText={`x${count}`}
                        onHover={() => setInspectedCard(card)}
                        onClick={() => setInspectedCard(card)}
                        onRightClick={() => handleRemoveCard(cardId, false)}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <div className="text-xs font-bold text-purple-300 mb-1.5">
                Huyền Giới / Extra Deck ({activeDeck.extraDeck.length}/15)
              </div>
              {groupedExtra.length === 0 ? (
                <div className="p-3 rounded-xl border border-dashed border-purple-500/25 text-center text-xs text-purple-200/45">
                  Chưa có bài Hợp Bích Huyền Giới.
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {groupedExtra.map(([cardId, count]) => {
                    const card = getCardDef(cardId);
                    if (!card) return null;
                    return (
                      <CardFrame3D
                        key={cardId}
                        card={card}
                        size="xs"
                        badgeText={`x${count}`}
                        onHover={() => setInspectedCard(card)}
                        onClick={() => setInspectedCard(card)}
                        onRightClick={() => handleRemoveCard(cardId, true)}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Column 3: 143-Card Library (38%) */}
        <section className="h-full flex flex-col gap-2.5 p-3 border border-amber-500/25 rounded-xl bg-[#130e0b]/95 overflow-hidden">
          {/* Search */}
          <div className="relative">
            <Search className="w-4 h-4 text-amber-400/60 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Tìm tên, hiệu ứng hoặc mã lá (VD: Trần Hưng Đạo)..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-black/50 border border-amber-500/30 text-xs text-amber-50 placeholder-amber-200/35 focus:outline-none focus:border-amber-400"
            />
          </div>

          {/* Type Filter Buttons */}
          <div className="flex flex-wrap gap-1">
            {(
              [
                ['ALL', 'Tất cả'],
                ['CHARACTER', 'Nhân vật'],
                ['EXTRA_CHARACTER', 'Huyền Giới'],
                ['SPELL_NORMAL', 'Phép'],
                ['EQUIP', 'Trang Bị'],
                ['TRAP', 'Bẫy'],
                ['FIELD', 'Trận Đồ'],
              ] as [TypeFilter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTypeFilter(key)}
                className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer transition ${
                  typeFilter === key
                    ? 'bg-amber-500 text-stone-950'
                    : 'bg-black/40 text-amber-200/80 hover:bg-amber-500/20 border border-amber-500/20'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Element / Alignment / Star Filters */}
          <div className="grid grid-cols-3 gap-1.5 text-[11px]">
            <select
              value={elementFilter}
              onChange={(e) => setElementFilter(e.target.value as ElementType | 'ALL')}
              className="px-2 py-1 rounded bg-black/50 border border-amber-500/25 text-amber-100"
            >
              <option value="ALL">Hệ: Tất cả</option>
              {Object.entries(ELEMENT_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  Hệ {v}
                </option>
              ))}
            </select>

            <select
              value={alignmentFilter}
              onChange={(e) => setAlignmentFilter(e.target.value as Alignment | 'ALL')}
              className="px-2 py-1 rounded bg-black/50 border border-amber-500/25 text-amber-100"
            >
              <option value="ALL">Bản Chất: Tất cả</option>
              <option value="THIEN">Thiện</option>
              <option value="TRUNG_LAP">Trung Lập</option>
              <option value="AC">Ác</option>
            </select>

            <select
              value={starFilter}
              onChange={(e) => setStarFilter(e.target.value as StarFilter)}
              className="px-2 py-1 rounded bg-black/50 border border-amber-500/25 text-amber-100"
            >
              <option value="ALL">Sao: Tất cả</option>
              <option value="1-4">1 - 4 Sao</option>
              <option value="5-6">5 - 6 Sao</option>
              <option value="7+">7+ Sao</option>
            </select>
          </div>

          <div className="text-[11px] text-amber-200/60 flex justify-between">
            <span>Hiển thị {filteredLibrary.length} / {ALL_OFFICIAL_CARDS.length} lá</span>
            <span>Click trái hoặc kéo để thêm</span>
          </div>

          {/* Library Cards Grid */}
          <div className="flex-1 overflow-y-auto pr-1">
            <div className="flex flex-wrap gap-2 justify-start">
              {filteredLibrary.map((card) => {
                const count = copyCountMap.get(card.id) ?? 0;
                return (
                  <div
                    key={card.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', card.id)}
                  >
                    <CardFrame3D
                      card={card}
                      size="sm"
                      badgeText={`x${count}/${card.maxCopies}`}
                      onHover={() => setInspectedCard(card)}
                      onClick={() => handleAddCard(card)}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>
      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
}
