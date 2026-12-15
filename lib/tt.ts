/** Fixed-size transposition table for alpha-beta (Zobrist keys from chess.js). */

export const enum TTFlag {
  Exact = 0,
  Lower = 1, // fail-high — score is a lower bound
  Upper = 2, // fail-low — score is an upper bound
}

export type TTEntry = {
  key: bigint;
  depth: number;
  score: number;
  flag: TTFlag;
  bestMove: string | null; // UCI
  age: number;
};

export class TranspositionTable {
  readonly size: number;
  private readonly mask: bigint;
  private readonly table: (TTEntry | null)[];
  private generation = 0;

  constructor(sizeMb = 4) {
    // ~48 bytes/entry ballpark → slots, rounded down to power of 2
    const n = Math.max(1024, Math.floor((sizeMb * 1024 * 1024) / 48));
    const bits = Math.floor(Math.log2(n));
    this.size = 1 << bits;
    this.mask = BigInt(this.size - 1);
    this.table = new Array(this.size).fill(null);
  }

  clear() {
    this.table.fill(null);
    this.generation = 0;
  }

  newSearch() {
    this.generation = (this.generation + 1) & 0xffff;
  }

  private index(key: bigint): number {
    return Number(key & this.mask);
  }

  store(
    key: bigint,
    depth: number,
    score: number,
    flag: TTFlag,
    bestMove: string | null,
  ) {
    const idx = this.index(key);
    const existing = this.table[idx];
    if (existing && existing.key === key) {
      if (existing.depth > depth && existing.age === this.generation) return;
    } else if (
      existing &&
      existing.depth > depth + 2 &&
      existing.age === this.generation
    ) {
      return;
    }
    this.table[idx] = {
      key,
      depth,
      score,
      flag,
      bestMove,
      age: this.generation,
    };
  }

  probe(key: bigint): TTEntry | null {
    const entry = this.table[this.index(key)];
    if (!entry || entry.key !== key) return null;
    return entry;
  }
}
