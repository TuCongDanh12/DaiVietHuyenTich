export function nextRandom(seed: number): { value: number; nextSeed: number } {
  // Mulberry32 pure deterministic step
  const nextSeed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(nextSeed ^ (nextSeed >>> 15), 1 | nextSeed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextSeed };
}

export function randomInt(seed: number, maxExclusive: number): { value: number; nextSeed: number } {
  if (maxExclusive <= 1) {
    const r = nextRandom(seed);
    return { value: 0, nextSeed: r.nextSeed };
  }
  const r = nextRandom(seed);
  return { value: Math.floor(r.value * maxExclusive), nextSeed: r.nextSeed };
}

export function shuffleArray<T>(items: readonly T[], seed: number): { shuffled: T[]; nextSeed: number } {
  const result = [...items];
  let currentSeed = seed;
  for (let i = result.length - 1; i > 0; i--) {
    const { value: j, nextSeed } = randomInt(currentSeed, i + 1);
    currentSeed = nextSeed;
    const temp = result[i];
    const swapItem = result[j];
    if (temp !== undefined && swapItem !== undefined) {
      result[i] = swapItem;
      result[j] = temp;
    }
  }
  return { shuffled: result, nextSeed: currentSeed };
}

export function flipCoin(seed: number): { result: 'HEADS' | 'TAILS'; nextSeed: number } {
  const { value, nextSeed } = nextRandom(seed);
  return { result: value < 0.5 ? 'HEADS' : 'TAILS', nextSeed };
}
