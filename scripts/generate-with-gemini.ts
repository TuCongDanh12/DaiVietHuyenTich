import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

interface ArtPromptEntry {
  id: string;
  name: string;
  filename: string;
  prompt: string;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const promptsPath = path.join(rootDir, 'art-prompts.json');
const cardsDir = path.join(rootDir, 'apps', 'web', 'public', 'cards');
const envPath = path.join(rootDir, '.env');

function loadDotEnvIfNeeded(): void {
  if (process.env.GEMINI_API_KEY || !fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (key === 'GEMINI_API_KEY' && val) {
      process.env.GEMINI_API_KEY = val;
    }
  }
}

function cardExists(cardId: string): boolean {
  return ['.webp', '.png', '.jpg', '.jpeg'].some((ext) =>
    fs.existsSync(path.join(cardsDir, `${cardId}${ext}`)),
  );
}

function parseArg(flag: string, fallback: string): string {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1]!;
  return fallback;
}

async function generateOneWithRetry(
  ai: GoogleGenAI,
  entry: ArtPromptEntry,
  model: string,
  maxRetries = 3,
): Promise<boolean> {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model,
        input: entry.prompt,
        response_format: {
          type: 'image',
          aspect_ratio: '1:1',
          mime_type: 'image/jpeg',
        },
        store: false,
      });

      const img = interaction.output_image;
      if (img?.data) {
        const ext = img.mime_type?.includes('png') ? '.png' : '.jpg';
        const outFile = path.join(cardsDir, `${entry.id}${ext}`);
        fs.writeFileSync(outFile, Buffer.from(img.data, 'base64'));
        console.log(`[OK] ${entry.id} (${entry.name}) -> ${path.relative(rootDir, outFile)}`);
        return true;
      }
      console.warn(`[WARN] ${entry.id}: Phản hồi không có ảnh.`);
      return false;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('limit: 0') || msg.includes('Free Tier')) {
        console.error(`[STOP] ${entry.id}: ${msg}`);
        throw new Error(`FREE_TIER_LIMIT_ZERO: ${msg}`);
      }
      if (attempt < maxRetries && (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED'))) {
        const waitMs = attempt * 5000;
        console.warn(`[RETRY ${attempt}/${maxRetries}] ${entry.id} chạm rate limit, chờ ${waitMs / 1000}s...`);
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }
      console.error(`[FAIL] ${entry.id} (${entry.name}): ${msg}`);
      return false;
    }
  }
  return false;
}

async function main(): Promise<void> {
  loadDotEnvIfNeeded();
  if (!process.env.GEMINI_API_KEY) {
    console.error(
      'Thiếu GEMINI_API_KEY! Hãy đặt biến môi trường $env:GEMINI_API_KEY="..." hoặc tạo file .env ở thư mục gốc với nội dung GEMINI_API_KEY=...',
    );
    process.exit(1);
  }

  fs.mkdirSync(cardsDir, { recursive: true });
  const allEntries = JSON.parse(fs.readFileSync(promptsPath, 'utf8')) as ArtPromptEntry[];
  const pending = allEntries.filter((e) => !cardExists(e.id));

  const model = parseArg('--model', 'gemini-nano-banana-2.1');
  const concurrency = Math.max(1, Number(parseArg('--concurrency', '3')));
  const limit = Number(parseArg('--limit', String(pending.length)));
  const queue = pending.slice(0, limit);

  console.log(
    `Đã có: ${allEntries.length - pending.length}/${allEntries.length} lá. Cần tạo: ${queue.length} lá (model=${model}, concurrency=${concurrency}).`,
  );

  if (queue.length === 0) {
    console.log('Toàn bộ 143 lá bài đã có ảnh!');
    return;
  }

  const ai = new GoogleGenAI({});
  let okCount = 0;
  let idx = 0;

  async function worker(): Promise<void> {
    while (idx < queue.length) {
      const current = queue[idx++]!;
      const ok = await generateOneWithRetry(ai, current, model);
      if (ok) okCount++;
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, () => worker()));
  console.log(`Hoàn tất: ${okCount}/${queue.length} lá vừa được tạo thành công.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
