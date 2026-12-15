"""Opening book lookup — Polyglot .bin or compact JSON."""

from __future__ import annotations

import json
import random
from pathlib import Path
from typing import Iterable

import chess
import chess.polyglot

# Default book path relative to package / repo
_DEFAULT_JSON = Path(__file__).resolve().parent.parent / "data" / "book" / "starter.json"
_DEFAULT_BIN = Path(__file__).resolve().parent.parent / "data" / "book" / "starter.bin"


class OpeningBook:
    """Lookup theory moves for a position.

    Supports:
    - Polyglot binary books (``*.bin``) via ``chess.polyglot``
    - Compact JSON: ``{ "<fen_key>": ["e2e4", ...], ... }`` where fen_key is
      the first 4 FEN fields (placement, turn, castling, ep).
    """

    def __init__(self, path: Path | str | None = None) -> None:
        self._json: dict[str, list[str]] | None = None
        self._bin_path: Path | None = None
        self.path = self._resolve_path(path)
        if self.path is not None:
            self._load(self.path)

    @staticmethod
    def _resolve_path(path: Path | str | None) -> Path | None:
        if path is not None:
            p = Path(path)
            return p if p.exists() else None
        if _DEFAULT_BIN.exists():
            return _DEFAULT_BIN
        if _DEFAULT_JSON.exists():
            return _DEFAULT_JSON
        return None

    def _load(self, path: Path) -> None:
        if path.suffix.lower() == ".bin":
            self._bin_path = path
            self._json = None
        else:
            with path.open(encoding="utf-8") as f:
                raw = json.load(f)
            self._json = {str(k): list(v) for k, v in raw.items()}
            self._bin_path = None

    @staticmethod
    def fen_key(board: chess.Board) -> str:
        parts = board.fen().split()
        return " ".join(parts[:4])

    def get_moves(self, board: chess.Board) -> list[chess.Move]:
        """Return legal book moves for the position (may be empty)."""
        candidates: list[chess.Move] = []
        if self._bin_path is not None:
            try:
                with chess.polyglot.open_reader(self._bin_path) as reader:
                    for entry in reader.find_all(board):
                        if entry.move in board.legal_moves:
                            candidates.append(entry.move)
            except (OSError, ValueError, IndexError):
                return []
        elif self._json is not None:
            key = self.fen_key(board)
            for uci in self._json.get(key, []):
                try:
                    move = chess.Move.from_uci(uci)
                except ValueError:
                    continue
                if move in board.legal_moves:
                    candidates.append(move)
        return candidates

    def pick_move(self, board: chess.Board, *, rng: random.Random | None = None) -> chess.Move | None:
        """Prefer the first (main) book move; rarely diversify among the rest."""
        moves = self.get_moves(board)
        if not moves:
            return None
        r = rng or random.Random()
        if len(moves) == 1 or r.random() < 0.9:
            return moves[0]
        return r.choice(moves[1:])

    def __bool__(self) -> bool:
        return self.path is not None
