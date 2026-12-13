import type { CardDefinition, DeckValidationResult } from '../types/card.js';

const registry = new Map<string, CardDefinition>();

export function registerCards(cards: readonly CardDefinition[]): void {
  for (const card of cards) {
    registry.set(card.id, card);
  }
}

export function clearRegistry(): void {
  registry.clear();
}

export function getCardDef(cardId: string): CardDefinition | undefined {
  return registry.get(cardId);
}

export function getAllCardDefs(): CardDefinition[] {
  return Array.from(registry.values());
}

export function validateDeck(
  mainDeck: readonly string[],
  extraDeck: readonly string[],
  customRegistry?: Map<string, CardDefinition>,
): DeckValidationResult {
  const errors: string[] = [];
  const lookup = (id: string) => (customRegistry ? customRegistry.get(id) : registry.get(id));

  if (mainDeck.length < 40 || mainDeck.length > 60) {
    errors.push(`Chính Bộ (Main Deck) phải có từ 40 đến 60 lá (hiện tại: ${mainDeck.length}).`);
  }

  if (extraDeck.length > 15) {
    errors.push(`Huyền Giới (Extra Deck) tối đa 15 lá (hiện tại: ${extraDeck.length}).`);
  }

  const copyCounts = new Map<string, number>();

  for (const cardId of mainDeck) {
    const def = lookup(cardId);
    if (!def) {
      errors.push(`Không tìm thấy lá bài mã "${cardId}" trong Chính Bộ.`);
      continue;
    }
    if (def.category === 'EXTRA_CHARACTER') {
      errors.push(`Lá Huyền Giới "${def.name}" (${cardId}) không được phép đặt trong Chính Bộ.`);
    }
    copyCounts.set(cardId, (copyCounts.get(cardId) ?? 0) + 1);
  }

  for (const cardId of extraDeck) {
    const def = lookup(cardId);
    if (!def) {
      errors.push(`Không tìm thấy lá bài mã "${cardId}" trong Huyền Giới.`);
      continue;
    }
    if (def.category !== 'EXTRA_CHARACTER') {
      errors.push(`Lá "${def.name}" (${cardId}) không phải bài Huyền Giới.`);
    }
    copyCounts.set(cardId, (copyCounts.get(cardId) ?? 0) + 1);
  }

  for (const [cardId, count] of copyCounts.entries()) {
    const def = lookup(cardId);
    if (!def) continue;
    if (count > def.maxCopies) {
      errors.push(
        `Lá "${def.name}" (${cardId}) vượt quá giới hạn bản sao (${count}/${def.maxCopies}).`,
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
