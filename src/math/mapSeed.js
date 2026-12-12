/**
 * Mint a new assault seed. Even if the entropy source repeats a value (or
 * crypto is unavailable), no earlier assault in this session gets reused.
 * The odd increment walks every possible uint32 before wrapping around.
 */
export function nextUniqueMapSeed(usedSeeds, cryptoSource = globalThis.crypto,
  random = Math.random) {
  const value = new Uint32Array(1);
  let candidate;
  if (typeof cryptoSource?.getRandomValues === 'function') {
    cryptoSource.getRandomValues(value);
    candidate = value[0] >>> 0;
  } else {
    candidate = (Date.now() ^ Math.floor(random() * 0x100000000)) >>> 0;
  }
  while (usedSeeds.has(candidate)) {
    candidate = (candidate + 0x9e3779b9) >>> 0;
  }
  usedSeeds.add(candidate);
  return candidate;
}
