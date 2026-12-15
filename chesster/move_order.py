"""Move ordering: TT move, MVV-LVA captures, killers, history heuristic."""

from __future__ import annotations

import chess

from chesster.eval import PIECE_VALUES

# Killer moves: two slots per ply
MAX_PLY = 128


class MoveOrderer:
    def __init__(self) -> None:
        self.killers: list[list[chess.Move | None]] = [[None, None] for _ in range(MAX_PLY)]
        # history[color][from][to]
        self.history = [
            [[0] * 64 for _ in range(64)],
            [[0] * 64 for _ in range(64)],
        ]

    def clear(self) -> None:
        self.killers = [[None, None] for _ in range(MAX_PLY)]
        self.history = [
            [[0] * 64 for _ in range(64)],
            [[0] * 64 for _ in range(64)],
        ]

    def update_killer(self, ply: int, move: chess.Move) -> None:
        if ply < 0 or ply >= MAX_PLY:
            return
        if self.killers[ply][0] != move:
            self.killers[ply][1] = self.killers[ply][0]
            self.killers[ply][0] = move

    def update_history(self, board: chess.Board, move: chess.Move, depth: int) -> None:
        color = 1 if board.turn == chess.WHITE else 0
        bonus = depth * depth
        h = self.history[color][move.from_square][move.to_square]
        self.history[color][move.from_square][move.to_square] = min(h + bonus, 100_000)

    def _mvv_lva(self, board: chess.Board, move: chess.Move) -> int:
        victim = board.piece_at(move.to_square)
        attacker = board.piece_at(move.from_square)
        if victim is None:
            # En passant
            if board.is_en_passant(move):
                return PIECE_VALUES[chess.PAWN] * 10 - PIECE_VALUES[chess.PAWN]
            return 0
        atk_val = PIECE_VALUES.get(attacker.piece_type, 0) if attacker else 0
        vic_val = PIECE_VALUES.get(victim.piece_type, 0)
        return vic_val * 10 - atk_val

    def score_move(
        self,
        board: chess.Board,
        move: chess.Move,
        ply: int,
        tt_move: chess.Move | None,
    ) -> int:
        if tt_move is not None and move == tt_move:
            return 1_000_000
        if move.promotion:
            promo_bonus = PIECE_VALUES.get(move.promotion, 0)
            base = 700_000 + promo_bonus
            if board.is_capture(move):
                base += self._mvv_lva(board, move)
            return base
        if board.is_capture(move) or board.is_en_passant(move):
            return 500_000 + self._mvv_lva(board, move)
        if ply < MAX_PLY:
            if self.killers[ply][0] == move:
                return 400_000
            if self.killers[ply][1] == move:
                return 399_000
        color = 1 if board.turn == chess.WHITE else 0
        return self.history[color][move.from_square][move.to_square]

    def ordered_moves(
        self,
        board: chess.Board,
        ply: int,
        tt_move: chess.Move | None = None,
        captures_only: bool = False,
    ) -> list[chess.Move]:
        if captures_only:
            moves = list(board.generate_legal_captures())
            # Also include checks in quiescence via caller if needed
        else:
            moves = list(board.legal_moves)
        moves.sort(
            key=lambda m: self.score_move(board, m, ply, tt_move),
            reverse=True,
        )
        return moves
