# High-level overview

## The big idea

Chesster is playing a guessing game with perfect information:

> “If I make this move, and they always answer with their best reply, and I always answer with my best reply… who’s winning when things settle down?”

It doesn’t “feel” like a human. It **looks ahead**, **scores** each future board, and picks the move that leads to the best score **assuming both sides play well**.

It does **not** use neural nets. It is a classical **minimax / alpha-beta** engine.

---

## Three layers (remember only these)

### 1. Opening book — “I already know this”

If the position is in a known opening line, return that move immediately.  
No thinking. Like recalling theory.

### 2. Search — “Let’s look ahead”

If not in the book, explore a tree of moves:

```
Now
 ├─ My move A
 │    ├─ Their reply A1
 │    └─ Their reply A2
 └─ My move B
      ├─ Their reply B1
      └─ Their reply B2
```

At the end of each path, it asks: **how good is this board for me?**

### 3. Evaluation — “How good is this board?”

A formula that turns a position into a number (**centipawns**):

| Score | Rough meaning |
|-------|----------------|
| `+100` | You’re up about a pawn |
| `0` | Equal |
| `-100` | You’re down about a pawn |
| Huge (±30000 range) | Checkmate soon |

It adds material, good squares, king safety, pawns, and more. Imperfect, but fast and good enough for the search to compare futures.

---

## The key rule (plain English)

At every turn:

- **You** choose the move that makes your **best final score as large as possible**
- **They** choose the move that makes your score as **small as possible** (because what’s good for you is bad for them)

So Chesster isn’t optimistic. It doesn’t assume the opponent blunders. It plans against **best resistance**.

---

## Why it doesn’t look at every move

A chess tree explodes (dozens of moves each ply). Looking at everything is impossible.

So it uses a trick called **alpha-beta**:

1. Try a promising move first → learn “I can already force at least +2.”
2. Later, if another line clearly can’t beat +2 against good defense → **stop searching that line**.

Same answer as full search when move order is good — just much less work.

**Intuition:** Once you know a safe plan that wins a rook, you don’t carefully analyze every useless pawn push.

---

## Why “look deeper in steps” (iterative deepening)

It doesn’t jump straight to depth 10.

It does depth 1, then 2, then 3… until time runs out.

Why that helps:

- Always have a finished answer if the clock stops
- Shallow results tell it **which moves to try first** at deeper levels
- Deeper search = stronger play (usually)

---

## Why it doesn’t stop mid-capture (quiescence)

If search stopped the moment “depth runs out” while queens are hanging, it would be blind.

So at the leaves it keeps looking at **captures and checks** until the position is “quiet,” then evaluates.

**Intuition:** Don’t judge a fight in the middle of an exchange — wait until the dust settles.

---

## One story that ties it together

You’re White. Two candidate moves:

1. **Capture a hanging rook**
2. **Nudge a pawn**

Chesster roughly does this:

1. **Order:** try the capture first (looks tactically big).
2. **Look ahead:** they recapture, you recapture… after quiet, you’re up ~a rook → score ~`+500`.
3. Now α is high: “I already have a great plan.”
4. Pawn-nudge lines can’t reach `+500` against decent play → pruned or discarded.
5. **Return:** capture the rook.

That’s the whole engine, emotionally:

**Book if known → look ahead smartly → score quiet boards → pick the move that survives best against best replies.**

---

## Two engines, same idea

| Where | What |
|-------|------|
| Python (`chesster/`) | Fuller, stronger search (CLI / library) |
| Web (`lib/engine.ts`) | Same idea, shallower, runs in the browser |

---

## Mental model (one line)

**Chesster = a careful planner that scores future boards with a formula, assumes the opponent fights back, and skips paths that can’t beat a plan it already found.**

---

Next: [Mathematical examples →](02-mathematical-examples.md)
