"""Transposition table using Zobrist hashes from python-chess."""

from __future__ import annotations

from dataclasses import dataclass
from enum import IntEnum
from typing import Optional


class TTFlag(IntEnum):
    EXACT = 0
    LOWER = 1  # fail-high / beta cutoff — score is lower bound
    UPPER = 2  # fail-low / alpha fail — score is upper bound


@dataclass
class TTEntry:
    key: int
    depth: int
    score: int
    flag: TTFlag
    best_move: Optional[str]  # UCI string
    age: int = 0


class TranspositionTable:
    """Fixed-size TT with simple replacement (prefer deeper / newer)."""

    def __init__(self, size_mb: int = 16) -> None:
        # Rough entry size ~64 bytes; size_mb → number of slots (power of 2)
        n = max(1024, (size_mb * 1024 * 1024) // 64)
        # Round down to power of 2
        bits = n.bit_length() - 1
        self.size = 1 << bits
        self.mask = self.size - 1
        self.table: list[Optional[TTEntry]] = [None] * self.size
        self.generation = 0

    def clear(self) -> None:
        self.table = [None] * self.size
        self.generation = 0

    def new_search(self) -> None:
        self.generation += 1

    def store(
        self,
        key: int,
        depth: int,
        score: int,
        flag: TTFlag,
        best_move: Optional[str],
    ) -> None:
        idx = key & self.mask
        existing = self.table[idx]
        if existing is not None and existing.key == key:
            if existing.depth > depth and existing.age == self.generation:
                return
        elif existing is not None and existing.depth > depth + 2 and existing.age == self.generation:
            return
        self.table[idx] = TTEntry(
            key=key,
            depth=depth,
            score=score,
            flag=flag,
            best_move=best_move,
            age=self.generation,
        )

    def probe(self, key: int) -> Optional[TTEntry]:
        entry = self.table[key & self.mask]
        if entry is None or entry.key != key:
            return None
        return entry
