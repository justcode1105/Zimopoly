// Seeded, deterministic RNG (mulberry32). Pure: every call takes a seed and returns the next one.
// Same seed + same actions => identical game. Needed for tests, bug reports and multiplayer sync.

export function nextRandom(seed) {
  const t = (seed + 0x6d2b79f5) >>> 0;
  let r = Math.imul(t ^ (t >>> 15), 1 | t);
  r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
  return { value: ((r ^ (r >>> 14)) >>> 0) / 4294967296, seed: t };
}

export function rollDie(seed) {
  const { value, seed: next } = nextRandom(seed);
  return { value: Math.floor(value * 6) + 1, seed: next };
}

// Fisher-Yates. Returns { array, seed } and never mutates the input.
export function shuffle(items, seed) {
  const array = [...items];
  let s = seed;
  for (let i = array.length - 1; i > 0; i--) {
    const r = nextRandom(s);
    s = r.seed;
    const j = Math.floor(r.value * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return { array, seed: s };
}
