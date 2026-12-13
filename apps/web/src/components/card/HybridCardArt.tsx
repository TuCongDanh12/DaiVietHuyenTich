import { useEffect, useState } from 'react';
import type { CardDefinition } from '@dvht/shared-engine';
import { ProceduralSvgArt } from './ProceduralSvgArt';

const EXTS = ['webp', 'png', 'jpg'] as const;
const resolvedArtCache = new Map<string, (typeof EXTS)[number] | 'SVG'>();

export function HybridCardArt({
  card,
  className = '',
}: {
  card: CardDefinition;
  className?: string;
}) {
  const cached = resolvedArtCache.get(card.id);
  const [extIndex, setExtIndex] = useState<number>(() => {
    if (!cached) return 0;
    if (cached === 'SVG') return EXTS.length;
    return EXTS.indexOf(cached);
  });

  useEffect(() => {
    const hit = resolvedArtCache.get(card.id);
    if (!hit) {
      setExtIndex(0);
    } else if (hit === 'SVG') {
      setExtIndex(EXTS.length);
    } else {
      setExtIndex(EXTS.indexOf(hit));
    }
  }, [card.id]);

  if (extIndex >= EXTS.length) {
    return <ProceduralSvgArt card={card} className={className} />;
  }

  const currentExt = EXTS[extIndex]!;

  return (
    <img
      src={`/cards/${card.id}.${currentExt}`}
      alt={card.name}
      loading="lazy"
      draggable={false}
      onLoad={() => {
        resolvedArtCache.set(card.id, currentExt);
      }}
      onError={() => {
        const next = extIndex + 1;
        if (next >= EXTS.length) {
          resolvedArtCache.set(card.id, 'SVG');
        }
        setExtIndex(next);
      }}
      className={`w-full h-full object-cover select-none ${className}`}
    />
  );
}
