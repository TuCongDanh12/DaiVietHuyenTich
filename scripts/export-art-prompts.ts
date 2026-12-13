import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_OFFICIAL_CARDS } from '../packages/shared-engine/src/engine/effectResolver.js';

const STYLE_SUFFIX =
  'Vietnamese mythological trading card game artwork, modern Vietnamese lacquer painting (Sơn Mài) mixed with dark fantasy anime illustration, gold leaf accents, dramatic rim lighting, centered composition, no text, no watermark, 1:1 square aspect ratio';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.resolve(__dirname, '../art-prompts.json');

const prompts = ALL_OFFICIAL_CARDS.map((card) => ({
  id: card.id,
  name: card.name,
  rarity: card.rarity,
  category: card.category,
  filename: `${card.id}.webp`,
  prompt: `${card.artPrompt}, ${STYLE_SUFFIX}`,
}));

fs.writeFileSync(outPath, JSON.stringify(prompts, null, 2), 'utf8');
console.log(`Exported ${prompts.length} card art prompts to ${outPath}`);
