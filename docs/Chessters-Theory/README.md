# Chesster’s Theory

How Chesster chooses a move — from intuition to math to code.

| Doc | What you’ll learn |
|-----|-------------------|
| [High-level overview](01-high-level.md) | The big idea in plain language |
| [Mathematical examples](02-mathematical-examples.md) | Worked numbers (αβ, eval, SEE, pruning) |
| [Architecture map](03-architecture.md) | How the pipeline maps onto `chesster/` and the web engine |

**Live demo:** https://kavins69.github.io/Chesster/  
**Repo:** https://github.com/kavins69/Chesster

---

## One-line summary

Chesster is a **classical planner**: it looks ahead, scores quiet boards with a formula, assumes the opponent fights back, and skips paths that cannot beat a plan it already found.
