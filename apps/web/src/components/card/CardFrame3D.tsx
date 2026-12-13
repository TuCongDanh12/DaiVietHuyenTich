import type { DragEvent, MouseEvent, PointerEvent } from 'react';
import { useState } from 'react';
import { Star } from 'lucide-react';
import type { CardDefinition } from '@dvht/shared-engine';
import { ELEMENT_LABELS, getCardFrameTheme } from '../../utils/cardHelpers';
import { HybridCardArt } from './HybridCardArt';

export interface CardFrame3DProps {
  card: CardDefinition;
  size?: 'board' | 'xs' | 'sm' | 'md' | 'lg';
  landscape?: boolean;
  effectiveAtk?: number;
  effectiveDef?: number;
  badgeText?: string;
  selected?: boolean;
  onClick?: () => void;
  onRightClick?: (e: MouseEvent) => void;
  onHover?: () => void;
  onHoverEnd?: () => void;
  onPointerDown?: (e: PointerEvent<HTMLDivElement>) => void;
  draggable?: boolean;
  onDragStart?: (card: CardDefinition, e: DragEvent<HTMLDivElement>) => void;
  onDragEnd?: () => void;
}

const SIZE_CLASSES: Record<NonNullable<CardFrame3DProps['size']>, string> = {
  board: 'w-[54px] sm:w-[62px] xl:w-[68px] aspect-[5/7] text-[8px]',
  xs: 'w-20 aspect-[5/7] text-[9px]',
  sm: 'w-28 aspect-[5/7] text-[10px]',
  md: 'w-36 aspect-[5/7] text-xs',
  lg: 'w-56 aspect-[5/7] text-sm',
};

const LANDSCAPE_SIZE_CLASSES: Record<NonNullable<CardFrame3DProps['size']>, string> = {
  board: 'w-[74px] sm:w-[84px] xl:w-[92px] aspect-[7/5] text-[8px]',
  xs: 'w-[76px] sm:w-[86px] xl:w-[94px] aspect-[7/5] text-[8px]',
  sm: 'w-36 aspect-[7/5] text-[10px]',
  md: 'w-48 aspect-[7/5] text-xs',
  lg: 'w-72 aspect-[7/5] text-sm',
};

export function CardFrame3D({
  card,
  size = 'sm',
  landscape = false,
  effectiveAtk,
  effectiveDef,
  badgeText,
  selected = false,
  onClick,
  onRightClick,
  onHover,
  onHoverEnd,
  onPointerDown,
  draggable = false,
  onDragStart,
  onDragEnd,
}: CardFrame3DProps) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, hover: false });
  const theme = getCardFrameTheme(card);
  const isCharacter = card.category === 'CHARACTER' || card.category === 'EXTRA_CHARACTER';

  const displayAtk = effectiveAtk ?? card.baseAtk ?? 0;
  const displayDef = effectiveDef ?? card.baseDef ?? 0;
  const atkColor =
    effectiveAtk !== undefined && card.baseAtk !== undefined
      ? effectiveAtk > card.baseAtk
        ? 'text-emerald-400'
        : effectiveAtk < card.baseAtk
          ? 'text-rose-400'
          : 'text-amber-100'
      : 'text-amber-100';
  const defColor =
    effectiveDef !== undefined && card.baseDef !== undefined
      ? effectiveDef > card.baseDef
        ? 'text-emerald-400'
        : effectiveDef < card.baseDef
          ? 'text-rose-400'
          : 'text-amber-100'
      : 'text-amber-100';

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (size === 'board') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -py * 16, ry: px * 16, hover: true });
  };

  return (
    <div
      draggable={draggable}
      onPointerDown={onPointerDown}
      onDragStart={(e) => {
        setTilt({ rx: 0, ry: 0, hover: false });
        onDragStart?.(card, e);
      }}
      onDragEnd={() => onDragEnd?.()}
      onClick={onClick}
      onContextMenu={(e) => {
        if (onRightClick) {
          e.preventDefault();
          onRightClick(e);
        }
      }}
      onMouseEnter={() => {
        onHover?.();
        setTilt((t) => ({ ...t, hover: true }));
      }}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => {
        onHoverEnd?.();
        setTilt({ rx: 0, ry: 0, hover: false });
      }}
      style={
        size === 'board'
          ? undefined
          : {
              transform: `perspective(650px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(${tilt.hover ? 1.04 : 1})`,
              transition: tilt.hover ? 'transform 60ms ease-out' : 'transform 220ms ease-out',
            }
      }
      className={`relative rounded-lg p-[2px] bg-gradient-to-br ${theme.outer} cursor-pointer select-none shadow-lg ${
        selected ? 'ring-2 ring-amber-300 shadow-amber-400/30' : ''
      } ${landscape ? LANDSCAPE_SIZE_CLASSES[size] : SIZE_CLASSES[size]}`}
    >
      <div className={`relative w-full h-full rounded-[6px] overflow-hidden flex flex-col ${theme.inner}`}>
        {/* Header */}
        <div className={`px-1.5 py-0.5 border-b flex items-center justify-between gap-1 ${theme.header}`}>
          <span className="font-bold truncate leading-tight">{card.name}</span>
          {card.element && (
            <span className="shrink-0 px-1 py-[1px] rounded bg-black/40 text-[8px] font-semibold uppercase tracking-wider">
              {ELEMENT_LABELS[card.element]}
            </span>
          )}
        </div>

        {/* Stars */}
        {isCharacter && card.level !== undefined && !landscape && (
          <div className="px-1.5 py-[2px] flex items-center justify-end gap-[1px] bg-black/30">
            {Array.from({ length: Math.min(card.level, 10) }).map((_, idx) => (
              <Star key={idx} className="w-2.5 h-2.5 fill-amber-400 text-amber-500" />
            ))}
          </div>
        )}

        {/* Artwork */}
        <div className="relative flex-1 mx-1 my-0.5 rounded overflow-hidden border border-amber-400/25 bg-black/50">
          <HybridCardArt key={card.id} card={card} />
          {badgeText && (
            <div className="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-black/80 border border-amber-400/60 text-[9px] font-bold text-amber-300">
              {badgeText}
            </div>
          )}
          <div className="absolute bottom-0.5 left-1 px-1 rounded bg-black/70 text-[8px] font-bold text-amber-200/90">
            {card.rarity}
          </div>
        </div>

        {/* Footer stats or spell/trap tag */}
        {isCharacter ? (
          <div className="px-1.5 py-0.5 bg-black/60 border-t border-white/10 flex items-center justify-between font-mono font-bold">
            <span className={`${atkColor} ${landscape ? 'opacity-70' : ''}`}>
              {landscape ? `A:${displayAtk}` : `ATK ${displayAtk}`}
            </span>
            <span className={`${defColor} ${landscape ? 'underline decoration-sky-400' : ''}`}>
              {landscape ? `D:${displayDef}` : `DEF ${displayDef}`}
            </span>
          </div>
        ) : (
          <div className="px-1.5 py-0.5 bg-black/60 border-t border-white/10 text-center font-semibold text-amber-200/90 truncate">
            {card.category === 'SPELL' ? card.subType ?? 'PHÉP' : card.subType ?? 'BẪY'}
          </div>
        )}

        {/* Holographic Foil Overlay for SSR / UR */}
        {(card.rarity === 'SSR' || card.rarity === 'UR') && (
          <div
            className="pointer-events-none absolute inset-0 holo-foil transition-opacity duration-200"
            style={{ opacity: tilt.hover ? 0.85 : card.rarity === 'SSR' ? 0.38 : 0.15 }}
          />
        )}
      </div>
    </div>
  );
}
