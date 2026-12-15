# Mathematical examples

Worked numbers using Chesster’s actual units and constants from `chesster/search.py` and `chesster/eval.py`.

| Constant | Value | Role |
|----------|------:|------|
| Centipawn | `100` = 1 pawn | Score unit |
| `MATE_SCORE` | `30000` | Mate base score |
| `ASPIRATION_WINDOW` | `40` | Narrow window around last score |
| `RFP_MARGIN` | `80` | Reverse futility margin per depth |

---

## 0. Score units

Piece values (centipawns):

| Piece | Value \(v\) |
|-------|------------:|
| Pawn | \(100\) |
| Knight | \(325\) |
| Bishop | \(335\) |
| Rook | \(500\) |
| Queen | \(975\) |

Eval returns score from **side to move**:

\[
\text{eval}(s) > 0 \Rightarrow \text{side to move is better}
\]

After a move, **negamax** flips the sign:

\[
\text{score}(s, m) = -\text{search}(s \circ m)
\]

So “good for me after I move” is “bad for them in the child.”

---

## 1. Minimax (no pruning) — tiny tree

At a leaf (depth 0), evaluate for the side to move. At an interior node:

\[
V(s) =
\begin{cases}
\text{evaluate}(s) & \text{if depth } = 0 \\
\max_m \big(-V(s \circ m)\big) & \text{otherwise}
\end{cases}
\]

**Toy absolute scores** (White’s outlook after each full reply):

| Line | Score for White |
|------|----------------:|
| Move \(A\), Black’s best reply | \(-10\) |
| Move \(B\), Black’s best reply | \(+20\) |

White chooses \(\max(-10, +20)\):

\[
\text{best} = B,\quad \text{score} = +20\text{ cp}
\]

**Meaning:** prefer \(B\) because even against Black’s best reply, White stays about \(+0.20\) pawns ahead.

Chesster is **not** optimistic: it plans against best resistance.

---

## 2. Alpha-beta pruning

Maintain window \((\alpha, \beta)\):

- \(\alpha\): best score **already proven** for the side to move
- \(\beta\): bound for the opponent — cutoff when score \(\ge \beta\)

**Cutoff rule:**

\[
\text{if } \text{score} \ge \beta \Rightarrow \text{return (fail high); prune remaining moves}
\]

### Walkthrough

1. Search a strong move first → learn you can force at least \(\alpha = -10\) (or better).
2. Later, a line proves \(\text{score} \ge \beta\) for the current window → **stop** looking at sibling moves.
3. Same best move as full minimax when ordering is good — far fewer nodes.

**Savings:** branching factor \(b \approx 35\), depth \(d\):

- Full minimax \(\sim b^{d}\)
- Well-ordered αβ approaches \(\sim b^{d/2}\)

**Intuition:** once you already have a plan that wins a rook, don’t deeply analyze every useless pawn push.

---

## 3. Aspiration window

From iterative deepening in `Engine.search`: after depth \(d-1\) finishes with score \(s\), depth \(d\) often starts with:

\[
\alpha = s - 40,\quad \beta = s + 40
\]

**Example:** \(s = +55\)

\[
\alpha = 15,\quad \beta = 95
\]

| True value \(v\) | What happens |
|------------------|--------------|
| \(v = 60\) (inside) | Cheap search; done |
| \(v = 120\) (\(v \ge \beta\)) | Fail high → **re-search** full window |
| \(v = 0\) (\(v \le \alpha\)) | Fail low → **re-search** full window |

**Intent:** most positions change slowly between depths, so a \(\pm 0.40\) pawn window usually contains \(v\).

---

## 4. Evaluation — material + PST

Absolute score (White minus Black), then flip for side to move:

\[
S_{\text{abs}} = S_W - S_B + \tau,\quad
\text{eval} =
\begin{cases}
S_{\text{abs}} & \text{White to move} \\
-S_{\text{abs}} & \text{Black to move}
\end{cases}
\]

(\(\tau\) = small tempo bonus.)

**Toy:** White up a pawn, ignore PST:

\[
S_W - S_B = 100 \Rightarrow \text{eval(White to move)} \approx +100
\]

**With PST:** knight on a poor square (PST \(\approx -50\)) vs a good square (PST \(\approx +20\)):

\[
\Delta \approx 20 - (-50) = +70\text{ cp}
\]

Same material, better square → search prefers improving the piece.

Evaluation also folds in pawn structure, mobility, king safety, rook files, knight outposts, bishop pair — see `chesster/eval.py`.

---

## 5. MVV-LVA move ordering

From `chesster/move_order.py`:

\[
\text{MVV-LVA}(m) = 10\,v_{\text{victim}} - v_{\text{attacker}}
\]

| Capture | Score |
|---------|------:|
| PxQ | \(10\cdot975 - 100 = 9650\) |
| QxP | \(10\cdot100 - 975 = 25\) |
| NxR | \(10\cdot500 - 325 = 4675\) |

Captures get a large base (`500000 + MVV-LVA`) so they are tried before quiet moves. Better captures first → earlier β-cutoffs.

Priority overall: TT move → promotions → captures (MVV-LVA) → killers → history.

---

## 6. Static Exchange Evaluation (SEE)

SEE asks: if we capture on a square and both sides keep recapturing with the least valuable piece each time, what is the net material?

**Example:** White \(N \times p\), Black recaptures with pawn, White recaptures with pawn:

1. White takes pawn: \(+100\)
2. Black takes knight: \(-325\)
3. White takes pawn: \(+100\)

Running balance:

\[
\begin{align*}
\text{after 1: } &+100 \\
\text{after 2: } &+100-325 = -225 \\
\text{after 3: } &-225+100 = -125
\end{align*}
\]

If SEE \(< 0\), quiescence often **skips** the capture (`see(board, move) < 0`).

**Rule of thumb:** don’t search “hang your knight for a pawn” when the recapture chain loses material.

---

## 7. Null-move pruning

Idea: if you **pass** (null move) and still remain \(\ge \beta\) after a reduced-depth search, the position is so strong that this node is a cutoff.

Reduction: \(R = 2 + \lfloor d/4 \rfloor\).

**Example:** \(d = 8\)

\[
R = 2 + 2 = 4,\quad \text{null search depth} = 8 - 1 - 4 = 3
\]

If the null-move search still fails high relative to \(\beta\), return \(\beta\) and skip real moves.

Disabled in check / when only king+pawns remain (zugzwang risk).

---

## 8. Reverse futility pruning

At depth \(d \le 3\), not in check (`RFP_MARGIN = 80`):

\[
\text{if } \text{eval}(s) - 80\cdot d \ge \beta \Rightarrow \text{return eval}(s)
\]

**Example:** \(d=2\), \(\beta = 50\), \(\text{eval} = 250\)

\[
250 - 80\cdot 2 = 90 \ge 50 \Rightarrow \text{cutoff}
\]

**Meaning:** you’re already ~2.5 pawns up statically; at shallow depth, don’t bother.

---

## 9. Late-move reduction (LMR)

For quiet move number \(k > 3\) at depth \(d \ge 3\):

\[
d' = d - 1 - r,\quad r \in \{1,2\}
\]

Search at \(d'\). If score still \(> \alpha\), **re-search** at full \(d-1\).

**Example:** \(d=6\), quiet move \(k=8\), \(r=2\):

\[
\text{first try depth } = 6-1-2 = 3
\]

If that returns \(\le \alpha\), trust the reduction. If \(> \alpha\), verify at depth \(5\).

---

## 10. Mate scores

\[
\text{score} = 30000 - p
\]

where \(p\) is plies to mate for the mating side.

| Mate in | Score (approx) |
|---------|---------------:|
| 1 ply | \(29999\) |
| 3 plies | \(29997\) |

Closer mates rank higher. Stored with ply adjustment so mate distance stays consistent across depths.

Reported “mate in \(N\) moves”:

\[
N = \left\lceil \frac{p}{2} \right\rceil
\]

---

## 11. End-to-end numeric story

Position: White to move; can win a free rook or push a useless pawn.

1. Eval before move: \(+20\) (slight edge).
2. Depth-1 quiescence on \(\text{Q}\times\text{r}\): SEE \(\approx +500\); quiet score \(\sim +520\).
3. Quiet pawn push: leaf \(\sim +25\).
4. Alpha-beta: after the capture, \(\alpha \approx +500\).
5. Pawn push cannot beat \(500\) → discarded.
6. Best move: capture; score \(\approx +5.00\) pawns.

**Miniature of the whole algorithm:**

order tactics first → raise \(\alpha\) → prune quiet junk → deepen with iterative windows.

---

## Related code

| Topic | Module |
|-------|--------|
| Search / αβ / quiescence / ID | `chesster/search.py` |
| Evaluation | `chesster/eval.py` |
| Move ordering | `chesster/move_order.py` |
| SEE | `chesster/see.py` |
| Transposition table | `chesster/tt.py` |
| Opening book | `chesster/book.py` |
| Public API | `chesster/api.py` |
| Browser engine | `lib/engine.ts` |

---

← [High-level overview](01-high-level.md) · [Architecture map →](03-architecture.md)
