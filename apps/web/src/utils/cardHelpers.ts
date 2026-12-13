import type { Alignment, CardDefinition, ElementType } from '@dvht/shared-engine';

export const ELEMENT_LABELS: Record<ElementType, string> = {
  KIM: 'Kim',
  MOC: 'Mộc',
  THUY: 'Thủy',
  HOA: 'Hỏa',
  THO: 'Thổ',
  THAN: 'Thần',
  MA: 'Ma',
};

export const ELEMENT_COLORS: Record<ElementType, { bg: string; text: string; border: string }> = {
  KIM: { bg: 'bg-yellow-500/20', text: 'text-yellow-300', border: 'border-yellow-500/50' },
  MOC: { bg: 'bg-emerald-500/20', text: 'text-emerald-300', border: 'border-emerald-500/50' },
  THUY: { bg: 'bg-sky-500/20', text: 'text-sky-300', border: 'border-sky-500/50' },
  HOA: { bg: 'bg-red-500/20', text: 'text-red-300', border: 'border-red-500/50' },
  THO: { bg: 'bg-amber-600/20', text: 'text-amber-300', border: 'border-amber-500/50' },
  THAN: { bg: 'bg-yellow-300/25', text: 'text-amber-200', border: 'border-amber-300/60' },
  MA: { bg: 'bg-purple-500/25', text: 'text-purple-300', border: 'border-purple-500/50' },
};

export const ALIGNMENT_LABELS: Record<Alignment, string> = {
  THIEN: 'Thiện',
  TRUNG_LAP: 'Trung Lập',
  AC: 'Ác',
};

export function getCardTypeLabel(card: CardDefinition): string {
  if (card.category === 'EXTRA_CHARACTER') return 'Huyền Giới (Hợp Bích)';
  if (card.category === 'CHARACTER') return 'Nhân Vật';
  if (card.category === 'SPELL') {
    switch (card.subType) {
      case 'EQUIP':
        return 'Phép Trang Bị';
      case 'FIELD':
        return 'Trận Đồ / Địa Hình';
      case 'QUICK_PLAY':
        return 'Phép Tức Thời';
      case 'CONTINUOUS':
        return 'Phép Vĩnh Cửu';
      default:
        return 'Phép Thường';
    }
  }
  switch (card.subType) {
    case 'COUNTER':
      return 'Bẫy Phản Kích';
    case 'CONTINUOUS':
      return 'Bẫy Vĩnh Cửu';
    default:
      return 'Bẫy Thường';
  }
}

export function getCardFrameTheme(card: CardDefinition): {
  outer: string;
  inner: string;
  header: string;
  accent: string;
} {
  if (card.rarity === 'SSR') {
    return {
      outer: 'from-amber-300 via-yellow-500 to-amber-700 border-amber-300',
      inner: 'bg-gradient-to-b from-[#2b1f0d] via-[#1c1308] to-[#120c05]',
      header: 'bg-amber-950/90 text-amber-100 border-amber-400/60',
      accent: 'text-amber-300',
    };
  }
  if (card.category === 'EXTRA_CHARACTER') {
    return {
      outer: 'from-purple-400 via-violet-700 to-indigo-950 border-purple-400/70',
      inner: 'bg-gradient-to-b from-[#231238] via-[#160b24] to-[#0d0617]',
      header: 'bg-purple-950/90 text-purple-100 border-purple-400/50',
      accent: 'text-purple-300',
    };
  }
  if (card.category === 'SPELL') {
    return {
      outer: 'from-emerald-400 via-teal-700 to-emerald-950 border-emerald-400/70',
      inner: 'bg-gradient-to-b from-[#0b2b26] via-[#071c19] to-[#04110f]',
      header: 'bg-emerald-950/90 text-emerald-100 border-emerald-400/50',
      accent: 'text-emerald-300',
    };
  }
  if (card.category === 'TRAP') {
    return {
      outer: 'from-rose-400 via-rose-800 to-fuchsia-950 border-rose-400/70',
      inner: 'bg-gradient-to-b from-[#330d20] via-[#200814] to-[#14040c]',
      header: 'bg-rose-950/90 text-rose-100 border-rose-400/50',
      accent: 'text-rose-300',
    };
  }
  // Standard Character: bronze-orange
  return {
    outer: 'from-amber-500 via-orange-800 to-stone-900 border-amber-500/70',
    inner: 'bg-gradient-to-b from-[#2c190d] via-[#1b1009] to-[#100905]',
    header: 'bg-amber-950/90 text-amber-50 border-amber-500/50',
    accent: 'text-amber-300',
  };
}
