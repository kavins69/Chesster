"""Iterative deepening alpha-beta search with quiescence and time control."""

from __future__ import annotations

import time
from dataclasses import dataclass, field

import chess
import chess.polyglot

from chesster.eval import PIECE_VALUES, evaluate
from chesster.move_order import MoveOrderer
from chesster.see import see
from chesster.tt import TTFlag, TranspositionTable

MATE_SCORE = 30_000
MATE_BOUND = 29_000
MAX_DEPTH = 64
INF = 100_000
ASPIRATION_WINDOW = 40
RFP_MARGIN = 80  # reverse futility margin per depth


class SearchTimeout(Exception):
    pass


@dataclass
class SearchResult:
    move: chess.Move | None
    score: int
    depth: int
    nodes: int
    pv: list[chess.Move] = field(default_factory=list)
    mate: int | None = None


def _zobrist(board: chess.Board) -> int:
    return chess.polyglot.zobrist_hash(board)


class Engine:
    def __init__(self, tt_size_mb: int = 16) -> None:
        self.tt = TranspositionTable(tt_size_mb)
        self.orderer = MoveOrderer()
        self.nodes = 0
        self._deadline: float | None = None
        self._check_counter = 0
        self._stop = False

    def _check_time(self) -> None:
        self._check_counter += 1
        if self._check_counter & 2047:
            return
        if self._deadline is not None and time.perf_counter() >= self._deadline:
            self._stop = True
            raise SearchTimeout()

    def _is_mate_score(self, score: int) -> bool:
        return abs(score) >= MATE_BOUND

    def _mate_distance(self, score: int) -> int | None:
        """Mate in N plies for side to move (positive = we mate, negative = we get mated)."""
        if score >= MATE_BOUND:
            # score = MATE_SCORE - ply_to_mate → distance in moves ≈ ceil(ply/2)
            ply = MATE_SCORE - score
            return (ply + 1) // 2
        if score <= -MATE_BOUND:
            ply = MATE_SCORE + score
            return -((ply + 1) // 2)
        return None

    def _adjust_mate_in(self, score: int, ply: int) -> int:
        if score > MATE_BOUND:
            return score - ply
        if score < -MATE_BOUND:
            return score + ply
        return score

    def _adjust_mate_out(self, score: int, ply: int) -> int:
        if score > MATE_BOUND:
            return score + ply
        if score < -MATE_BOUND:
            return score - ply
        return score

    def quiesce(self, board: chess.Board, alpha: int, beta: int, ply: int) -> int:
        self._check_time()
        self.nodes += 1

        if board.is_checkmate():
            return -MATE_SCORE + ply
        if board.is_stalemate() or board.is_insufficient_material():
            return 0

        stand_pat = evaluate(board)
        if stand_pat >= beta:
            return beta
        if stand_pat > alpha:
            alpha = stand_pat

        if board.is_check():
            moves = self.orderer.ordered_moves(board, ply)
        else:
            moves = self.orderer.ordered_moves(board, ply, captures_only=True)

        for move in moves:
            in_check = board.is_check()
            if not in_check and not board.is_capture(move) and not board.is_en_passant(move):
                continue
            if not in_check:
                victim = board.piece_at(move.to_square)
                if victim is not None:
                    if stand_pat + PIECE_VALUES.get(victim.piece_type, 0) + 200 < alpha:
                        continue
                # Skip clearly losing captures (SEE)
                if see(board, move) < 0:
                    continue

            board.push(move)
            score = -self.quiesce(board, -beta, -alpha, ply + 1)
            board.pop()

            if score >= beta:
                return beta
            if score > alpha:
                alpha = score
        return alpha

    def alphabeta(
        self,
        board: chess.Board,
        depth: int,
        alpha: int,
        beta: int,
        ply: int,
        allow_null: bool = True,
    ) -> int:
        self._check_time()
        self.nodes += 1

        if board.is_checkmate():
            return -MATE_SCORE + ply
        if board.is_stalemate() or board.is_insufficient_material():
            return 0
        if board.is_repetition(2) or board.halfmove_clock >= 100:
            return 0

        alpha = max(alpha, -MATE_SCORE + ply)
        beta = min(beta, MATE_SCORE - ply - 1)
        if alpha >= beta:
            return alpha

        in_check = board.is_check()
        orig_depth = depth
        if in_check:
            depth += 1

        key = _zobrist(board)
        tt_move: chess.Move | None = None
        entry = self.tt.probe(key)
        if entry is not None:
            if entry.best_move:
                try:
                    tt_move = chess.Move.from_uci(entry.best_move)
                    if tt_move not in board.legal_moves:
                        tt_move = None
                except ValueError:
                    tt_move = None
            if entry.depth >= orig_depth and not in_check:
                score = self._adjust_mate_out(entry.score, ply)
                if entry.flag == TTFlag.EXACT:
                    return score
                if entry.flag == TTFlag.LOWER and score >= beta:
                    return score
                if entry.flag == TTFlag.UPPER and score <= alpha:
                    return score

        if depth <= 0:
            return self.quiesce(board, alpha, beta, ply)

        static_eval = evaluate(board)

        # Reverse futility pruning: if eval is far above beta, fail high early
        if (
            not in_check
            and depth <= 3
            and abs(beta) < MATE_BOUND
            and static_eval - RFP_MARGIN * depth >= beta
        ):
            return static_eval

        # Null-move pruning (R = 2 + depth/4)
        if (
            allow_null
            and depth >= 3
            and not in_check
            and static_eval >= beta
            and any(
                board.pieces(pt, board.turn)
                for pt in (chess.KNIGHT, chess.BISHOP, chess.ROOK, chess.QUEEN)
            )
        ):
            R = 2 + depth // 4
            board.push(chess.Move.null())
            null_score = -self.alphabeta(board, depth - 1 - R, -beta, -beta + 1, ply + 1, False)
            board.pop()
            if null_score >= beta:
                return beta

        best_score = -INF
        best_move: chess.Move | None = None
        flag = TTFlag.UPPER
        moves = self.orderer.ordered_moves(board, ply, tt_move)
        move_count = 0

        for move in moves:
            move_count += 1
            is_capture = board.is_capture(move) or board.is_en_passant(move)
            # Skip losing captures at shallow depths when not in check
            if (
                not in_check
                and is_capture
                and depth <= 2
                and see(board, move) < -50
            ):
                continue

            board.push(move)
            gives_check = board.is_check()
            reduction = 0
            if (
                depth >= 3
                and move_count > 3
                and not in_check
                and not gives_check
                and not is_capture
                and move.promotion is None
            ):
                # Late-move reduction: deeper cuts for later quiet moves
                reduction = 1 + (1 if move_count > 6 and depth >= 5 else 0)
                reduction = min(reduction, depth - 1)
            score = -self.alphabeta(board, depth - 1 - reduction, -beta, -alpha, ply + 1)
            if reduction and score > alpha:
                score = -self.alphabeta(board, depth - 1, -beta, -alpha, ply + 1)
            board.pop()

            if score > best_score:
                best_score = score
                best_move = move
            if score > alpha:
                alpha = score
                flag = TTFlag.EXACT
                if alpha >= beta:
                    flag = TTFlag.LOWER
                    if not is_capture:
                        self.orderer.update_killer(ply, move)
                        self.orderer.update_history(board, move, depth)
                    break

        if move_count == 0:
            return -MATE_SCORE + ply if in_check else 0

        self.tt.store(
            key,
            orig_depth,
            self._adjust_mate_in(best_score, ply),
            flag,
            best_move.uci() if best_move else None,
        )
        return best_score

    def _extract_pv(self, board: chess.Board, max_len: int = 16) -> list[chess.Move]:
        pv: list[chess.Move] = []
        seen: set[int] = set()
        for _ in range(max_len):
            key = _zobrist(board)
            if key in seen:
                break
            seen.add(key)
            entry = self.tt.probe(key)
            if entry is None or not entry.best_move:
                break
            try:
                move = chess.Move.from_uci(entry.best_move)
            except ValueError:
                break
            if move not in board.legal_moves:
                break
            pv.append(move)
            board.push(move)
        for _ in pv:
            board.pop()
        return pv

    def _root_search(
        self,
        board: chess.Board,
        depth: int,
        ordered: list[chess.Move],
        alpha: int = -INF,
        beta: int = INF,
    ) -> tuple[chess.Move, int]:
        """Search root moves explicitly; return (best_move, score)."""
        return self._root_search_window(board, depth, ordered, alpha, beta)

    def _root_search_window(
        self,
        board: chess.Board,
        depth: int,
        ordered: list[chess.Move],
        alpha: int,
        beta: int,
    ) -> tuple[chess.Move, int]:
        """Root search with an explicit alpha/beta window (aspiration)."""
        best_move = ordered[0]
        best_score = -INF
        a = alpha

        for i, move in enumerate(ordered):
            board.push(move)
            if depth == 1:
                score = -self.quiesce(board, -beta, -a, 1)
            else:
                # PVS: full window for first move, then null window
                if i == 0:
                    score = -self.alphabeta(board, depth - 1, -beta, -a, 1)
                else:
                    score = -self.alphabeta(board, depth - 1, -a - 1, -a, 1)
                    if score > a:
                        score = -self.alphabeta(board, depth - 1, -beta, -a, 1)
            board.pop()

            if score > best_score:
                best_score = score
                best_move = move
                if score > a:
                    a = score
                    if a >= beta:
                        break

        key = _zobrist(board)
        # Only store EXACT when we searched inside a full-ish window
        flag = TTFlag.EXACT
        if best_score <= alpha:
            flag = TTFlag.UPPER
        elif best_score >= beta:
            flag = TTFlag.LOWER
        self.tt.store(key, depth, self._adjust_mate_in(best_score, 0), flag, best_move.uci())
        return best_move, best_score


    def search(
        self,
        board: chess.Board,
        *,
        time_ms: int | None = None,
        depth: int | None = None,
    ) -> SearchResult:
        self.nodes = 0
        self._stop = False
        self._check_counter = 0
        self.tt.new_search()
        self.orderer.clear()

        if depth is not None:
            max_depth = depth
            self._deadline = None
        else:
            max_depth = MAX_DEPTH
            limit = 2000 if time_ms is None else time_ms
            self._deadline = time.perf_counter() + limit / 1000.0

        root_moves = list(board.legal_moves)
        if not root_moves:
            score = evaluate(board)
            return SearchResult(move=None, score=score, depth=0, nodes=self.nodes, pv=[])

        best_move = root_moves[0]
        best_score = 0
        completed_depth = 0
        best_pv: list[chess.Move] = []

        try:
            for d in range(1, max_depth + 1):
                ordered = self.orderer.ordered_moves(board, 0, best_move if d > 1 else None)
                if d <= 2:
                    move, score = self._root_search(board, d, ordered)
                else:
                    # Aspiration window around previous score
                    alpha = best_score - ASPIRATION_WINDOW
                    beta = best_score + ASPIRATION_WINDOW
                    move, score = self._root_search_window(board, d, ordered, alpha, beta)
                    if score <= alpha or score >= beta:
                        # Research full window on fail
                        move, score = self._root_search(board, d, ordered)
                best_move = move
                best_score = score
                completed_depth = d
                best_pv = self._extract_pv(board)
                if not best_pv:
                    best_pv = [best_move]

                if self._is_mate_score(score):
                    break
        except SearchTimeout:
            pass

        mate = self._mate_distance(best_score) if self._is_mate_score(best_score) else None

        return SearchResult(
            move=best_move,
            score=best_score,
            depth=completed_depth,
            nodes=self.nodes,
            pv=best_pv,
            mate=mate,
        )
