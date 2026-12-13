import { AnimatePresence, motion } from 'framer-motion';
import { getCardDef, type ChainLink, type VisualEvent } from '@dvht/shared-engine';

export function ChainStackOverlay({ chain }: { chain: ChainLink[] }) {
  if (chain.length === 0) return null;
  return (
    <div className="fixed right-4 top-20 z-30 flex flex-col gap-1.5 pointer-events-none">
      <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300 bg-black/75 px-2.5 py-1 rounded border border-amber-500/40">
        Chuỗi Phản Kích (LIFO)
      </div>
      {[...chain].reverse().map((link) => {
        const def = getCardDef(link.cardId);
        return (
          <motion.div
            key={link.linkNumber}
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-2 shadow-lg ${
              link.negated
                ? 'bg-stone-900/90 border-stone-600 text-stone-400 line-through'
                : 'bg-rose-950/90 border-rose-400/60 text-amber-100'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-amber-500 text-stone-950 font-black flex items-center justify-center text-[11px]">
              {link.linkNumber}
            </span>
            <span>{def?.name ?? link.cardId}</span>
            <span className="text-[10px] text-amber-300/80">Spd {link.spellSpeed}</span>
          </motion.div>
        );
      })}
    </div>
  );
}

export function AnimationOverlay({ event }: { event: VisualEvent | null }) {
  if (!event) return null;

  let text: string | null = null;
  let tone = 'bg-amber-950/90 border-amber-400 text-amber-200';

  switch (event.type) {
    case 'CARD_SUMMONED': {
      const def = getCardDef(event.cardId);
      text = `Triệu hồi: ${def?.name ?? event.cardId}!`;
      tone = 'bg-amber-950/95 border-amber-400 text-amber-200';
      break;
    }
    case 'SPELL_ACTIVATED': {
      const def = getCardDef(event.cardId);
      text = `Kích hoạt Phép: ${def?.name ?? event.cardId}`;
      tone = 'bg-emerald-950/95 border-emerald-400 text-emerald-200';
      break;
    }
    case 'TRAP_ACTIVATED': {
      const def = getCardDef(event.cardId);
      text = `Bẫy Bật Mở: ${def?.name ?? event.cardId}!`;
      tone = 'bg-rose-950/95 border-rose-400 text-rose-200';
      break;
    }
    case 'ATTACK_DECLARED':
      text = '⚔️ Tuyên Bố Tấn Công!';
      tone = 'bg-red-950/95 border-red-400 text-red-100';
      break;
    case 'LP_CHANGED':
      text = `${event.delta > 0 ? '+' : ''}${event.delta} LP (${event.reason})`;
      tone =
        event.delta < 0
          ? 'bg-rose-950/95 border-rose-400 text-rose-200'
          : 'bg-emerald-950/95 border-emerald-400 text-emerald-200';
      break;
    case 'COIN_FLIPPED':
      text = `Tung Xu: ${event.result === 'HEADS' ? 'NGỬA' : 'SẤP'}`;
      break;
    default:
      break;
  }

  if (!text) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-20 z-40 flex justify-center">
      <AnimatePresence mode="wait">
        <motion.div
          key={`${event.type}_${text}`}
          initial={{ y: -18, opacity: 0, scale: 0.9 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 12, opacity: 0 }}
          transition={{ duration: 0.22 }}
          className={`px-5 py-2 rounded-full border-2 text-sm font-extrabold shadow-2xl backdrop-blur ${tone}`}
        >
          {text}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
