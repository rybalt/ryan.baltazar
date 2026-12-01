# Notation catalog

Math and technical notation for the user's own documents. The audience is a single
expert reader, so prefer symbols and standard conventions where they compress
meaning. Don't down-convert these into prose — that's `enduser-docs` house style,
not this skill's.

## Render target

Pick the form by where the text renders:

- **Terminals, chat, GitHub/GitLab markdown, most PKM tools:** plain Unicode
  (`∈`, `≤`, `[a, b)`). Renders everywhere, diffs cleanly, copy-pastes. This is the
  default.
- **LaTeX / MathJax / KaTeX targets only** (some static-site generators, notebooks):
  `$…$` inline or `$$…$$` display, or `\(…\)` / `\[…\]`. Use only when you've
  confirmed the target renders math; otherwise the raw `\frac{}{}` is noise.

When unsure, use Unicode. A readable `O(n log n)` beats an unrendered `$O(n \log n)$`.

## Logic

| Symbol | Meaning | Notes |
|---|---|---|
| `iff`, `⇔`, `≡` | if and only if / equivalent | "iff" in prose; `⇔`/`≡` in formulae |
| `⟹`, `⇒` | implies | |
| `∴` | therefore | |
| `∀` | for all | |
| `∃`, `∄` | there exists / does not exist | |
| `¬` | not | |
| `∧`, `∨` | and, or | logical conjunction / disjunction |

## Sets and relations

| Symbol | Meaning |
|---|---|
| `∈`, `∉` | element of / not an element of |
| `⊆`, `⊂` | subset / proper subset |
| `⊇`, `⊃` | superset / proper superset |
| `∪`, `∩` | union, intersection |
| `∅` | empty set |
| `\|` | "such that" in set-builder |

Set-builder: `{ x ∈ ℕ | x < n }` — "the naturals below n". Keep the `such that` bar
spaced so it doesn't collide with a table-column pipe in markdown.

## Intervals

State the convention once when a document leans on it, then use the brackets:

| Form | Meaning |
|---|---|
| `[a, b]` | closed — includes both endpoints |
| `(a, b)` | open — excludes both endpoints |
| `[a, b)` | half-open — includes `a`, excludes `b` |
| `(a, b]` | half-open — excludes `a`, includes `b` |

Half-open `[a, b)` is the common one for indices and slices (length `b - a`); reach
for it by default when describing ranges over integers or array bounds.

## Comparison and arithmetic

| Symbol | Meaning |
|---|---|
| `≤`, `≥` | less/greater than or equal |
| `≠` | not equal |
| `≈` | approximately equal |
| `≡` | identical / defined as (context-dependent) |
| `⌊x⌋`, `⌈x⌉` | floor, ceiling |
| `∑`, `∏` | sum, product |

## Complexity

Asymptotic bounds, written inline as `O(·)` / `Θ(·)` / `Ω(·)`:

- `O(f)` — upper bound ("no worse than").
- `Θ(f)` — tight bound ("exactly, up to constants").
- `Ω(f)` — lower bound ("no better than").

Use `Θ` when you mean tight; don't write `O(n)` when you actually mean `Θ(n)`.

## Spec vocabulary

Precise terms for behavior, phrased tersely:

- **Precondition** — what must hold before a call (state it as an assertion, not a
  sentence: "pre: `list` non-empty").
- **Postcondition** — what holds after ("post: returns index in `[0, len)`").
- **Invariant** — what holds throughout ("inv: `head ≤ tail`").
- **Idempotent** — repeating the operation changes nothing after the first.
- **Total / partial** — defined for all inputs vs. some.

Prefer the assertion form (`pre:` / `post:` / `inv:` + a predicate) over a prose
paragraph when specifying a function or a loop.
