import { Shield, Sparkles, Swords } from 'lucide-react';
import type { CardDefinition } from '@dvht/shared-engine';
import {
  ALIGNMENT_LABELS,
  ELEMENT_COLORS,
  ELEMENT_LABELS,
  getCardTypeLabel,
} from '../../utils/cardHelpers';
import { CardFrame3D } from './CardFrame3D';

export function CardInspector({
  card,
  effectiveAtk,
  effectiveDef,
}: {
  card: CardDefinition | null;
  effectiveAtk?: number;
  effectiveDef?: number;
}) {
  if (!card) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center p-6 text-amber-200/50 border border-amber-500/20 rounded-xl bg-[#130e0b]/90">
        <Sparkles className="w-10 h-10 mb-3 text-amber-500/40" />
        <p className="text-sm font-medium">Di chuột hoặc chọn một lá bài để soi chi tiết chỉ số, hiệu ứng và điển tích.</p>
      </div>
    );
  }

  const elStyle = card.element ? ELEMENT_COLORS[card.element] : null;
  const isChar = card.category === 'CHARACTER' || card.category === 'EXTRA_CHARACTER';

  return (
    <div className="h-full flex flex-col gap-3 p-4 border border-amber-500/25 rounded-xl bg-[#130e0b]/95 overflow-y-auto">
      <div className="flex justify-center">
        <CardFrame3D
          card={card}
          size="lg"
          effectiveAtk={effectiveAtk}
          effectiveDef={effectiveDef}
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-amber-100 leading-snug">{card.name}</h3>
            <p className="text-xs text-amber-400/80">{getCardTypeLabel(card)}</p>
          </div>
          <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-xs font-bold text-amber-300">
            {card.id}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {card.element && elStyle && (
            <span className={`px-2 py-0.5 rounded border ${elStyle.bg} ${elStyle.text} ${elStyle.border}`}>
              Hệ {ELEMENT_LABELS[card.element]}
            </span>
          )}
          {card.alignment && (
            <span className="px-2 py-0.5 rounded border border-stone-600 bg-stone-800/80 text-stone-200">
              {ALIGNMENT_LABELS[card.alignment]}
            </span>
          )}
          {card.maxCopies === 1 && (
            <span className="px-2 py-0.5 rounded border border-rose-500/50 bg-rose-950/60 text-rose-300 font-semibold">
              Giới hạn 1 lá
            </span>
          )}
        </div>

        {isChar && (
          <div className="grid grid-cols-2 gap-2 p-2 rounded-lg bg-black/40 border border-amber-500/15 text-xs">
            <div className="flex items-center gap-1.5">
              <Swords className="w-3.5 h-3.5 text-amber-400" />
              <span className="text-amber-200/70">Công:</span>
              <span className="font-mono font-bold text-amber-100">
                {effectiveAtk ?? card.baseAtk ?? 0}
                {effectiveAtk !== undefined && card.baseAtk !== undefined && effectiveAtk !== card.baseAtk && (
                  <span className="text-[10px] text-amber-400/70 ml-1">(Gốc {card.baseAtk})</span>
                )}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-sky-400" />
              <span className="text-amber-200/70">Thủ:</span>
              <span className="font-mono font-bold text-amber-100">
                {effectiveDef ?? card.baseDef ?? 0}
              </span>
            </div>
          </div>
        )}

        {card.fusionMaterials && (
          <div className="p-2 rounded-lg bg-purple-950/40 border border-purple-500/30 text-xs text-purple-200">
            <span className="font-bold text-purple-300">Nguyên liệu Hợp Bích: </span>
            {card.fusionMaterials}
          </div>
        )}

        {card.tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {card.tags.map((tag) => (
              <span
                key={tag}
                className="px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-700/40 text-[10px] text-amber-300/90"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}

        <div className="p-2.5 rounded-lg bg-amber-950/25 border border-amber-500/20 text-xs leading-relaxed text-amber-50">
          <p className="font-semibold text-amber-300 mb-1">Hiệu Ứng:</p>
          <p>{card.effectText}</p>
        </div>

        <div className="p-2.5 rounded-lg bg-black/30 border border-stone-800 text-xs italic text-amber-200/70 leading-relaxed">
          “{card.lore}”
        </div>
      </div>
    </div>
  );
}
