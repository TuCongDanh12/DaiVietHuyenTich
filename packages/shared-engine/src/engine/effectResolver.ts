import { CHARACTER_CARDS } from '../data/characters.js';
import { EXTRA_DECK_CARDS } from '../data/extraDeck.js';
import { registerCards } from '../data/registry.js';
import { SPELL_CARDS } from '../data/spells.js';
import { TRAP_CARDS } from '../data/traps.js';
import { registerAllAuras } from './effects/auras.js';
import { registerAllCharacterEffects } from './effects/characterEffects.js';
import { registerAllSpellTrapEffects } from './effects/spellTrapEffects.js';

export const ALL_OFFICIAL_CARDS = [
  ...CHARACTER_CARDS,
  ...EXTRA_DECK_CARDS,
  ...SPELL_CARDS,
  ...TRAP_CARDS,
];

export function initOfficialGameData(): void {
  registerCards(ALL_OFFICIAL_CARDS);
  registerAllAuras();
  registerAllCharacterEffects();
  registerAllSpellTrapEffects();
}

// Automatically initialize on import
initOfficialGameData();
