import { useState } from 'react';
import { RotateCcw, ShieldAlert, Skull, Sparkles, Swords, X } from 'lucide-react';
import {
  getCardDef,
  type CardDefinition,
  type CardInstance,
  type SanitizedGameState,
  type VisibleOrHiddenCard,
} from '@dvht/shared-engine';
import { CardFrame3D } from '../card/CardFrame3D';

export function GraveyardModal({
  title,
  cardIds,
  cards,
  onClose,
  onInspect,
}: {
  title: string;
  cardIds: string[];
  cards: Record<string, VisibleOrHiddenCard>;
  onClose: () => void;
  onInspect: (def: CardDefinition) => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-[#16100d] border border-amber-500/40 shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-amber-500/25 flex items-center justify-between">
          <h3 className="font-bold text-amber-200 flex items-center gap-2">
            <Skull className="w-4 h-4 text-amber-400" /> {title} ({cardIds.length} lá)
          </h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-white/10 text-amber-200 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 max-h-[65vh] overflow-y-auto flex flex-wrap gap-2.5">
          {cardIds.length === 0 ? (
            <p className="text-sm text-amber-200/50 py-8 w-full text-center">Chưa có lá bài nào.</p>
          ) : (
            cardIds.map((id) => {
              const inst = cards[id];
              if (!inst || 'hidden' in inst) return null;
              const def = getCardDef(inst.cardId);
              if (!def) return null;
              return (
                <CardFrame3D
                  key={id}
                  card={def}
                  size="sm"
                  onHover={() => onInspect(def)}
                  onClick={() => onInspect(def)}
                />
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export function TributeModal({
  targetCard,
  requiredTributes,
  candidates,
  onConfirm,
  onCancel,
}: {
  targetCard: CardDefinition;
  requiredTributes: number;
  candidates: CardInstance[];
  onConfirm: (tributeIds: string[]) => void;
  onCancel: () => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);

  const toggle = (id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl rounded-2xl bg-[#18110d] border border-amber-500/50 shadow-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-bold text-amber-200">Chọn Vật Hiến Tế cho {targetCard.name}</h3>
            <p className="text-xs text-amber-200/70">
              Cần {requiredTributes} hiến tế (Linh thú Ngựa Sắt / Voi Chín Ngà tính 2 vật hiến tế cho hệ tương ứng).
            </p>
          </div>
          <button onClick={onCancel} className="p-1 rounded hover:bg-white/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-3 justify-center">
          {candidates.map((inst) => {
            const def = getCardDef(inst.cardId);
            if (!def) return null;
            return (
              <CardFrame3D
                key={inst.instanceId}
                card={def}
                size="sm"
                selected={selected.includes(inst.instanceId)}
                onClick={() => toggle(inst.instanceId)}
              />
            );
          })}
        </div>

        <div className="flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-semibold cursor-pointer"
          >
            Hủy
          </button>
          <button
            onClick={() => onConfirm(selected)}
            disabled={selected.length === 0}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-stone-950 text-xs font-bold cursor-pointer"
          >
            Xác Nhận Hiến Tế ({selected.length})
          </button>
        </div>
      </div>
    </div>
  );
}

export function ChainPromptModal({
  state,
  myPlayerId,
  eligibleCards,
  onActivate,
  onPass,
}: {
  state: SanitizedGameState;
  myPlayerId: string;
  eligibleCards: CardInstance[];
  onActivate: (card: CardInstance) => void;
  onPass: () => void;
}) {
  if (state.pendingPrompt?.type !== 'CHAIN_RESPONSE' || state.pendingPrompt.waitingPlayerId !== myPlayerId) {
    return null;
  }

  return (
    <div className="fixed inset-x-0 bottom-[112px] z-40 flex justify-center px-4 pointer-events-none">
      <div className="pointer-events-auto w-full max-w-lg rounded-2xl bg-[#1d1115]/95 border-2 border-rose-500/70 shadow-[0_0_32px_rgba(244,63,94,0.35)] px-4 py-2.5 space-y-2 backdrop-blur-md">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-400 animate-pulse shrink-0" />
            <div>
              <h4 className="text-xs font-bold text-rose-200">
                Cơ Hội Phản Kích Chuỗi (Chain {state.chain.length})
              </h4>
              <p className="text-[10px] text-rose-200/70">
                {eligibleCards.length > 0
                  ? 'Chọn lá bài bên dưới để kích hoạt phản kích hoặc Bỏ qua:'
                  : 'Không có bài kích hoạt — bấm Bỏ qua để tiếp tục.'}
              </p>
            </div>
          </div>
          <button
            onClick={onPass}
            className="px-3.5 py-1 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-500 text-xs font-bold text-amber-100 cursor-pointer shrink-0"
          >
            Bỏ Qua (Space)
          </button>
        </div>

        {eligibleCards.length > 0 && (
          <div className="flex flex-wrap gap-2 justify-center">
            {eligibleCards.map((inst) => {
              const def = getCardDef(inst.cardId);
              if (!def) return null;
              return (
                <div key={inst.instanceId} className="flex flex-col items-center gap-1">
                  <CardFrame3D card={def} size="board" onClick={() => onActivate(inst)} />
                  <button
                    onClick={() => onActivate(inst)}
                    className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-[10px] font-bold cursor-pointer"
                  >
                    Kích Hoạt
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function DiscardLimitModal({
  state,
  myPlayerId,
  onConfirm,
}: {
  state: SanitizedGameState;
  myPlayerId: string;
  onConfirm: (selectedIds: string[]) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  if (state.pendingPrompt?.type !== 'DISCARD_TO_HAND_LIMIT' || state.pendingPrompt.waitingPlayerId !== myPlayerId) {
    return null;
  }

  const required = Number(state.pendingPrompt.options.requiredDiscardCount ?? 1);
  const hand = state.players[myPlayerId]?.hand ?? [];

  const toggle = (id: string) => {
    setSelected((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < required
          ? [...prev, id]
          : prev,
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-[#17110d] border border-amber-500/50 p-5 space-y-4">
        <h3 className="font-bold text-amber-200">
          Giới Hạn Bài Trên Tay (Tối đa 6 lá) — Chọn {required} lá để bỏ xuống Âm Phủ
        </h3>
        <div className="flex flex-wrap gap-2 justify-center">
          {hand.map((id) => {
            const inst = state.cards[id];
            if (!inst || 'hidden' in inst) return null;
            const def = getCardDef(inst.cardId);
            if (!def) return null;
            return (
              <CardFrame3D
                key={id}
                card={def}
                size="sm"
                selected={selected.includes(id)}
                onClick={() => toggle(id)}
              />
            );
          })}
        </div>
        <div className="flex justify-end">
          <button
            disabled={selected.length !== required}
            onClick={() => {
              onConfirm(selected);
              setSelected([]);
            }}
            className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-stone-950 text-xs font-bold cursor-pointer"
          >
            Xác Nhận Bỏ ({selected.length}/{required})
          </button>
        </div>
      </div>
    </div>
  );
}

export function BattleReplayModal({
  state,
  myPlayerId,
  oppId,
  onSelect,
}: {
  state: SanitizedGameState;
  myPlayerId: string;
  oppId: string;
  onSelect: (targetId: string | null | 'CANCEL') => void;
}) {
  if (state.pendingPrompt?.type !== 'BATTLE_REPLAY' || state.pendingPrompt.waitingPlayerId !== myPlayerId) {
    return null;
  }

  const oppMonsters = (state.players[oppId]?.monsterZones ?? []).filter((id): id is string => id !== null);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#18100d] border border-amber-500/50 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Swords className="w-5 h-5 text-amber-400" />
          <h3 className="font-bold text-amber-200">Battle Replay — Chọn Lại Mục Tiêu Tấn Công</h3>
        </div>
        <div className="flex flex-wrap gap-2 justify-center">
          {oppMonsters.length === 0 ? (
            <button
              onClick={() => onSelect(null)}
              className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-600 text-xs font-bold cursor-pointer"
            >
              Tấn Công Trực Tiếp LP!
            </button>
          ) : (
            oppMonsters.map((id) => {
              const c = state.cards[id];
              const def = c && !('hidden' in c) ? getCardDef(c.cardId) : null;
              return (
                <button
                  key={id}
                  onClick={() => onSelect(id)}
                  className="px-3 py-2 rounded-xl bg-amber-900/50 hover:bg-amber-800 border border-amber-400/40 text-xs font-semibold cursor-pointer"
                >
                  {def ? def.name : 'Bài Úp Đối Thủ'}
                </button>
              );
            })
          )}
          <button
            onClick={() => onSelect('CANCEL')}
            className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-semibold cursor-pointer"
          >
            Hủy Đòn Đánh
          </button>
        </div>
      </div>
    </div>
  );
}

export function GameOverModal({
  state,
  myPlayerId,
  mode,
  rematchVotes,
  onRematch,
  onLeave,
}: {
  state: SanitizedGameState;
  myPlayerId: string;
  mode: 'PVP' | 'SOLO' | 'IDLE';
  rematchVotes: string[];
  onRematch: () => void;
  onLeave: () => void;
}) {
  if (!state.winnerId) return null;
  const iWon = state.winnerId === myPlayerId;
  const reasonLabel: Record<NonNullable<SanitizedGameState['winReason']>, string> = {
    LP_ZERO: 'Điểm Sinh Lực (LP) đối thủ về 0',
    DECK_OUT: 'Hết bài trong Bộ Bài chính',
    SURRENDER: 'Một bên đầu hàng',
    DISCONNECT: 'Mất kết nối quá thời gian quy định',
  };

  const myVoted = rematchVotes.includes(myPlayerId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div
        className={`w-full max-w-md rounded-2xl p-6 border-2 text-center space-y-4 shadow-2xl ${
          iWon
            ? 'bg-gradient-to-b from-[#291e0c] to-[#130d08] border-amber-400'
            : 'bg-gradient-to-b from-[#280e14] to-[#12080a] border-rose-500/70'
        }`}
      >
        <Sparkles className={`w-12 h-12 mx-auto ${iWon ? 'text-amber-300' : 'text-rose-400'}`} />
        <h2 className={`font-display text-3xl font-black ${iWon ? 'text-amber-300' : 'text-rose-300'}`}>
          {iWon ? 'CHIẾN THẮNG!' : 'THẤT BẠI!'}
        </h2>
        <p className="text-sm text-amber-100/80">
          {state.winReason ? reasonLabel[state.winReason] : 'Trận đấu kết thúc.'}
        </p>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
          <button
            onClick={onRematch}
            disabled={mode === 'PVP' && myVoted}
            className="flex-1 py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-stone-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            {mode === 'PVP'
              ? myVoted
                ? `Đã Chọn Đấu Lại (${rematchVotes.length}/2)`
                : 'Đấu Lại (Rematch)'
              : 'Chơi Lại'}
          </button>
          <button
            onClick={onLeave}
            className="py-2.5 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 text-amber-100 font-semibold text-sm cursor-pointer"
          >
            Về Trang Chủ
          </button>
        </div>
      </div>
    </div>
  );
}
