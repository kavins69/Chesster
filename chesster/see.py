"""Static exchange evaluation (SEE) for capture safety."""

from __future__ import annotations

import chess

from chesster.eval import PIECE_VALUES


def _piece_value(piece_type: chess.PieceType) -> int:
    return PIECE_VALUES.get(piece_type, 0)


def _attackers_with_occ(board: chess.Board, square: chess.Square, occupied: int) -> chess.SquareSet:
    """All attackers to ``square`` given a custom occupancy bitboard."""
    attackers = chess.SquareSet(0)
    attackers |= (
        chess.SquareSet(chess.BB_PAWN_ATTACKS[chess.BLACK][square])
        & board.pawns
        & board.occupied_co[chess.WHITE]
        & occupied
    )
    attackers |= (
        chess.SquareSet(chess.BB_PAWN_ATTACKS[chess.WHITE][square])
        & board.pawns
        & board.occupied_co[chess.BLACK]
        & occupied
    )
    attackers |= chess.SquareSet(chess.BB_KNIGHT_ATTACKS[square]) & board.knights & occupied
    attackers |= chess.SquareSet(chess.BB_KING_ATTACKS[square]) & board.kings & occupied
    diag = chess.BB_DIAG_ATTACKS[square][chess.BB_DIAG_MASKS[square] & occupied]
    attackers |= chess.SquareSet(diag) & (board.bishops | board.queens) & occupied
    rank = chess.BB_RANK_ATTACKS[square][chess.BB_RANK_MASKS[square] & occupied]
    file_ = chess.BB_FILE_ATTACKS[square][chess.BB_FILE_MASKS[square] & occupied]
    attackers |= chess.SquareSet(rank | file_) & (board.rooks | board.queens) & occupied
    return attackers


def _least_valuable(
    board: chess.Board, squares: chess.SquareSet
) -> tuple[chess.Square, chess.PieceType]:
    best_sq = next(iter(squares))
    best_val = 10_000
    best_type: chess.PieceType = chess.KING
    for sq in squares:
        piece = board.piece_at(sq)
        if piece is None:
            continue
        val = _piece_value(piece.piece_type)
        if val < best_val:
            best_val = val
            best_sq = sq
            best_type = piece.piece_type
    return best_sq, best_type


def see(board: chess.Board, move: chess.Move) -> int:
    """Approximate material gain (cp) from the capture sequence starting with ``move``.

    Positive favors the side that plays ``move``. Non-captures return 0.
    """
    if not (board.is_capture(move) or board.is_en_passant(move)):
        return 0

    to_sq = move.to_square
    from_sq = move.from_square
    side = board.turn
    attacker = board.piece_at(from_sq)
    if attacker is None:
        return 0

    if board.is_en_passant(move):
        gain = PIECE_VALUES[chess.PAWN]
        occupied = board.occupied ^ (1 << from_sq)
        cap_sq = to_sq - 8 if side == chess.WHITE else to_sq + 8
        occupied ^= 1 << cap_sq
    else:
        victim = board.piece_at(to_sq)
        gain = _piece_value(victim.piece_type) if victim else 0
        occupied = board.occupied ^ (1 << from_sq)

    attackers = _attackers_with_occ(board, to_sq, occupied)
    gains = [gain]
    side = not side
    last_type = attacker.piece_type

    while True:
        my_attackers = attackers & board.occupied_co[side] & occupied
        if not my_attackers:
            break
        att_sq, att_type = _least_valuable(board, my_attackers)
        occupied ^= 1 << att_sq
        attackers = _attackers_with_occ(board, to_sq, occupied)
        gains.append(_piece_value(last_type) - gains[-1])
        last_type = att_type
        side = not side

    for i in range(len(gains) - 2, -1, -1):
        gains[i] = -max(-gains[i], gains[i + 1])
    return gains[0]
