"""Hand-tuned static evaluation: material, PST, mobility, pawns, king safety."""

from __future__ import annotations

import chess

# Centipawn piece values (slightly bishop-preferring; knights soft in endgame via PST)
PIECE_VALUES = {
    chess.PAWN: 100,
    chess.KNIGHT: 325,
    chess.BISHOP: 335,
    chess.ROOK: 500,
    chess.QUEEN: 975,
    chess.KING: 0,
}

# Piece-square tables (White's perspective; Black mirrors via square_mirror).
# Indexed by square 0..63 (a1=0).

_PST_PAWN = [
    0,  0,  0,  0,  0,  0,  0,  0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5,  5, 10, 25, 25, 10,  5,  5,
    0,  0,  0, 20, 20,  0,  0,  0,
    5, -5,-10,  0,  0,-10, -5,  5,
    5, 10, 10,-20,-20, 10, 10,  5,
    0,  0,  0,  0,  0,  0,  0,  0,
]

_PST_KNIGHT = [
    -50,-40,-30,-30,-30,-30,-40,-50,
    -40,-20,  0,  0,  0,  0,-20,-40,
    -30,  0, 10, 15, 15, 10,  0,-30,
    -30,  5, 15, 20, 20, 15,  5,-30,
    -30,  0, 15, 20, 20, 15,  0,-30,
    -30,  5, 10, 15, 15, 10,  5,-30,
    -40,-20,  0,  5,  5,  0,-20,-40,
    -50,-40,-30,-30,-30,-30,-40,-50,
]

_PST_BISHOP = [
    -20,-10,-10,-10,-10,-10,-10,-20,
    -10,  0,  0,  0,  0,  0,  0,-10,
    -10,  0,  5, 10, 10,  5,  0,-10,
    -10,  5,  5, 10, 10,  5,  5,-10,
    -10,  0, 10, 10, 10, 10,  0,-10,
    -10, 10, 10, 10, 10, 10, 10,-10,
    -10,  5,  0,  0,  0,  0,  5,-10,
    -20,-10,-10,-10,-10,-10,-10,-20,
]

_PST_ROOK = [
     0,  0,  0,  0,  0,  0,  0,  0,
     5, 10, 10, 10, 10, 10, 10,  5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
     0,  0,  0,  5,  5,  0,  0,  0,
]

_PST_QUEEN = [
    -20,-10,-10, -5, -5,-10,-10,-20,
    -10,  0,  0,  0,  0,  0,  0,-10,
    -10,  0,  5,  5,  5,  5,  0,-10,
     -5,  0,  5,  5,  5,  5,  0, -5,
      0,  0,  5,  5,  5,  5,  0, -5,
    -10,  5,  5,  5,  5,  5,  0,-10,
    -10,  0,  5,  0,  0,  0,  0,-10,
    -20,-10,-10, -5, -5,-10,-10,-20,
]

_PST_KING_MG = [
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -20,-30,-30,-40,-40,-30,-30,-20,
    -10,-20,-20,-20,-20,-20,-20,-10,
     20, 20,  0,  0,  0,  0, 20, 20,
     20, 30, 10,  0,  0, 10, 30, 20,
]

_PST_KING_EG = [
    -50,-40,-30,-20,-20,-30,-40,-50,
    -30,-20,-10,  0,  0,-10,-20,-30,
    -30,-10, 20, 30, 30, 20,-10,-30,
    -30,-10, 30, 40, 40, 30,-10,-30,
    -30,-10, 30, 40, 40, 30,-10,-30,
    -30,-10, 20, 30, 30, 20,-10,-30,
    -30,-30,  0,  0,  0,  0,-30,-30,
    -50,-30,-30,-30,-30,-30,-30,-50,
]

_PST = {
    chess.PAWN: _PST_PAWN,
    chess.KNIGHT: _PST_KNIGHT,
    chess.BISHOP: _PST_BISHOP,
    chess.ROOK: _PST_ROOK,
    chess.QUEEN: _PST_QUEEN,
}

# Phase weights for middlegame/endgame blend (non-pawn material)
_PHASE_MAX = 4 * PIECE_VALUES[chess.KNIGHT] + 4 * PIECE_VALUES[chess.BISHOP] + 4 * PIECE_VALUES[chess.ROOK] + 2 * PIECE_VALUES[chess.QUEEN]

MOBILITY_WEIGHT = 2
DOUBLED_PAWN_PENALTY = 14
ISOLATED_PAWN_PENALTY = 12
BACKWARD_PAWN_PENALTY = 8
PASSED_PAWN_BONUS = [0, 10, 20, 40, 65, 100, 150, 0]
CONNECTED_PASSED_BONUS = 18
BISHOP_PAIR_BONUS = 35
ROOK_OPEN_FILE = 22
ROOK_SEMI_OPEN_FILE = 12
ROOK_ON_7TH = 20
KNIGHT_OUTPOST = 18
TEMPO_BONUS = 10
KING_PAWN_SHIELD = 8
KING_OPEN_FILE_PENALTY = 16
KING_ATTACK_UNIT = {chess.KNIGHT: 2, chess.BISHOP: 2, chess.ROOK: 3, chess.QUEEN: 5}
KING_SAFETY_WEIGHT = 10


def _pst_value(piece_type: chess.PieceType, square: chess.Square, color: chess.Color) -> int:
    table = _PST[piece_type]
    idx = square if color == chess.WHITE else chess.square_mirror(square)
    return table[idx]


def _king_pst(square: chess.Square, color: chess.Color, phase: float) -> int:
    idx = square if color == chess.WHITE else chess.square_mirror(square)
    mg = _PST_KING_MG[idx]
    eg = _PST_KING_EG[idx]
    return int(mg * phase + eg * (1.0 - phase))


def _game_phase(board: chess.Board) -> float:
    phase = 0
    for pt in (chess.KNIGHT, chess.BISHOP, chess.ROOK, chess.QUEEN):
        phase += len(board.pieces(pt, chess.WHITE)) * PIECE_VALUES[pt]
        phase += len(board.pieces(pt, chess.BLACK)) * PIECE_VALUES[pt]
    return min(1.0, phase / _PHASE_MAX) if _PHASE_MAX else 0.0


def _file_of(sq: chess.Square) -> int:
    return chess.square_file(sq)


def _rank_of(sq: chess.Square) -> int:
    return chess.square_rank(sq)


def _pawn_structure(board: chess.Board, color: chess.Color) -> int:
    pawns = board.pieces(chess.PAWN, color)
    enemy = board.pieces(chess.PAWN, not color)
    score = 0
    files = [0] * 8
    for sq in pawns:
        files[_file_of(sq)] += 1

    for sq in pawns:
        f = _file_of(sq)
        r = _rank_of(sq)
        if files[f] > 1:
            score -= DOUBLED_PAWN_PENALTY
        isolated = True
        for df in (-1, 1):
            nf = f + df
            if 0 <= nf < 8 and files[nf]:
                isolated = False
                break
        if isolated:
            score -= ISOLATED_PAWN_PENALTY

        # Backward: no friendly pawn support behind on adjacent files, enemy controls stop
        support_rank = r - 1 if color == chess.WHITE else r + 1
        has_support = False
        if 0 <= support_rank < 8:
            for df in (-1, 1):
                nf = f + df
                if 0 <= nf < 8 and chess.square(nf, support_rank) in pawns:
                    has_support = True
                    break
        if not isolated and not has_support:
            stop = r + 1 if color == chess.WHITE else r - 1
            if 0 <= stop < 8:
                stop_sq = chess.square(f, stop)
                if board.is_attacked_by(not color, stop_sq) and not board.is_attacked_by(color, stop_sq):
                    score -= BACKWARD_PAWN_PENALTY

        # Passed pawn: no enemy pawn on same/adjacent files ahead
        ahead = range(r + 1, 8) if color == chess.WHITE else range(0, r)
        passed = True
        for ar in ahead:
            for af in (f - 1, f, f + 1):
                if 0 <= af < 8:
                    esq = chess.square(af, ar)
                    if esq in enemy:
                        passed = False
                        break
            if not passed:
                break
        if passed:
            advance = r if color == chess.WHITE else 7 - r
            score += PASSED_PAWN_BONUS[advance]
            # Connected passed: friendly pawn on adjacent file nearby
            for df in (-1, 1):
                nf = f + df
                if 0 <= nf < 8:
                    for dr in (-1, 0, 1):
                        nr = r + dr
                        if 0 <= nr < 8 and chess.square(nf, nr) in pawns:
                            score += CONNECTED_PASSED_BONUS
                            break
    return score


def _king_safety(board: chess.Board, color: chess.Color, phase: float) -> int:
    king_sq = board.king(color)
    if king_sq is None:
        return 0
    enemy = not color
    attack_score = 0
    # Zone around king
    for df in (-1, 0, 1):
        for dr in (-1, 0, 1):
            if df == 0 and dr == 0:
                continue
            f = _file_of(king_sq) + df
            r = _rank_of(king_sq) + dr
            if not (0 <= f < 8 and 0 <= r < 8):
                continue
            sq = chess.square(f, r)
            attackers = board.attackers(enemy, sq)
            for a in attackers:
                piece = board.piece_at(a)
                if piece is None:
                    continue
                attack_score += KING_ATTACK_UNIT.get(piece.piece_type, 0)

    safety = -attack_score * KING_SAFETY_WEIGHT

    # Pawn shield / open files in front of king (middlegame-weighted)
    if phase > 0.25:
        kf = _file_of(king_sq)
        kr = _rank_of(king_sq)
        shield = 0
        for df in (-1, 0, 1):
            f = kf + df
            if not (0 <= f < 8):
                continue
            friendly_on_file = False
            for r in range(8):
                sq = chess.square(f, r)
                piece = board.piece_at(sq)
                if piece and piece.piece_type == chess.PAWN and piece.color == color:
                    friendly_on_file = True
                    # Prefer pawns one or two ranks in front of the king
                    ahead = (r - kr) if color == chess.WHITE else (kr - r)
                    if ahead in (1, 2):
                        shield += KING_PAWN_SHIELD
            if not friendly_on_file:
                safety -= int(KING_OPEN_FILE_PENALTY * phase)
        safety += int(shield * phase)
    return safety


def _mobility(board: chess.Board, color: chess.Color) -> int:
    # Approximate: count attacks from minor/major pieces
    count = 0
    for pt in (chess.KNIGHT, chess.BISHOP, chess.ROOK, chess.QUEEN):
        for sq in board.pieces(pt, color):
            count += len(board.attacks(sq))
    return count * MOBILITY_WEIGHT


def _rook_features(board: chess.Board, color: chess.Color) -> int:
    score = 0
    own_pawns = board.pieces(chess.PAWN, color)
    enemy_pawns = board.pieces(chess.PAWN, not color)
    seventh = 6 if color == chess.WHITE else 1
    for sq in board.pieces(chess.ROOK, color):
        f = _file_of(sq)
        own_on_file = any(_file_of(p) == f for p in own_pawns)
        enemy_on_file = any(_file_of(p) == f for p in enemy_pawns)
        if not own_on_file and not enemy_on_file:
            score += ROOK_OPEN_FILE
        elif not own_on_file and enemy_on_file:
            score += ROOK_SEMI_OPEN_FILE
        if _rank_of(sq) == seventh:
            score += ROOK_ON_7TH
    return score


def _knight_outposts(board: chess.Board, color: chess.Color) -> int:
    score = 0
    enemy_pawns = board.pieces(chess.PAWN, not color)
    for sq in board.pieces(chess.KNIGHT, color):
        r = _rank_of(sq)
        f = _file_of(sq)
        # Outpost ranks: 4-6 for white, 3-1 for black (ranks 3-5 / 4-6 in 0-index)
        if color == chess.WHITE and r < 3:
            continue
        if color == chess.BLACK and r > 4:
            continue
        # Cannot be attacked by enemy pawns
        pawn_attacked = False
        attack_rank = r + 1 if color == chess.BLACK else r - 1
        if 0 <= attack_rank < 8:
            for df in (-1, 1):
                af = f + df
                if 0 <= af < 8 and chess.square(af, attack_rank) in enemy_pawns:
                    pawn_attacked = True
                    break
        if not pawn_attacked:
            # Prefer advanced outposts
            advance = r if color == chess.WHITE else 7 - r
            if advance >= 3:
                score += KNIGHT_OUTPOST + (advance - 3) * 4
    return score


def evaluate(board: chess.Board) -> int:
    """Return centipawn score from the side-to-move's perspective.

    Positive means the side to move is better.
    """
    if board.is_checkmate():
        return -30_000
    if board.is_stalemate() or board.is_insufficient_material() or board.can_claim_draw():
        return 0

    phase = _game_phase(board)
    white_score = 0
    black_score = 0

    for color in (chess.WHITE, chess.BLACK):
        score = 0
        for pt, value in PIECE_VALUES.items():
            if pt == chess.KING:
                continue
            pieces = board.pieces(pt, color)
            score += len(pieces) * value
            for sq in pieces:
                score += _pst_value(pt, sq, color)
        king_sq = board.king(color)
        if king_sq is not None:
            score += _king_pst(king_sq, color, phase)
        score += _pawn_structure(board, color)
        score += _mobility(board, color)
        score += _king_safety(board, color, phase)
        score += _rook_features(board, color)
        score += _knight_outposts(board, color)
        if color == chess.WHITE:
            white_score = score
        else:
            black_score = score

    if len(board.pieces(chess.BISHOP, chess.WHITE)) >= 2:
        white_score += BISHOP_PAIR_BONUS
    if len(board.pieces(chess.BISHOP, chess.BLACK)) >= 2:
        black_score += BISHOP_PAIR_BONUS

    absolute = white_score - black_score
    # Small tempo: side to move gets a nudge (helps move ordering / shallow search)
    stm = TEMPO_BONUS
    absolute = absolute + stm if board.turn == chess.WHITE else absolute - stm
    return absolute if board.turn == chess.WHITE else -absolute
