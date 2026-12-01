---
name: techwrite
description: >-
  Write, review, and edit the user's own working documents — implementation and
  stacked-diff plans (including `~/.claude/plans/*.md`), PKM notes under `~/pkm/**`
  (journal, design, reference, retros, tickets), project `docs/` and design/research
  notes, session retros, and internal/repo READMEs and CI docs. Use this skill
  whenever the user asks to "review this doc", "tighten this plan", "clean up these
  notes", "check my writing", or is drafting/editing any technical prose meant for
  themselves or their team rather than for Unity end users. It applies the user's
  personal style (concision, active voice, present tense, their DQ-tracking and
  source-reference conventions) and welcomes math/technical notation (interval
  brackets like `[a, b)`, `iff`, set and logic symbols) that Unity end-user docs
  forbid. Do NOT use this for anything a Unity *user* reads — manual pages under
  `Documentation/`, C# XML doc comments, `.mem.xml`, `CHANGELOG.md`, or release
  notes; those route to the `enduser-docs` skill where it is installed.
---

# Personal Technical Writing (techwrite)

Write and review the user's own working documents so they read the way the user
wants: terse, technical, and unafraid of math notation. This is the inverse of
`enduser-docs` — same mechanical craft, opposite audience.

## Audience and scope

You are writing for **one expert reader: the user.** Assume full domain knowledge.
Don't pad for newcomers, don't gloss familiar terms, don't democratize. Signal
density is the goal; every hedge or restatement is a cost.

**In scope:** plans (`~/.claude/plans/*.md` and stacked-diff plan docs), PKM notes
(`~/pkm/**`), project `docs/`, design and research notes, retros, and
internal/repo READMEs and CI docs. When in doubt about whether prose is "internal",
it probably is — this skill's register fits most technical writing that isn't
shipped to Unity users.

**Out of scope — defer to `enduser-docs` where it is installed:** anything a Unity
user reads. Manual
pages under `Documentation/`, C# XML doc comments (`<summary>`/`<param>`/…),
`.mem.xml`, `CHANGELOG.md`, and release notes. If a file is user-facing, stop and
say so rather than applying this skill's inversions to it.

## References and citation

Where it is installed, this skill **reuses the `enduser-docs` style library in
place** rather than copying it. The optional reference root is:

```
~/.claude/skills/enduser-docs/references/docs-style-learn-lxds/
```

It exists only on machines with a Unity repo installed. Check once whether it
resolves. If it doesn't, proceed silently from this skill's own rules,
`CLAUDE.md` and `references/notation.md`: don't mention the missing library, and
skip every step below that reads or cites it.

**Every recommendation cites the basename of its source**, so the user can verify
it. Cite only sources that exist on this machine. Disambiguate by directory only
on a basename collision. A source is one of:

- an `enduser-docs` style/format basename (for example `use-active-voice.md`),
  only when the reference root resolves,
- `CLAUDE.md` — the user's standing conventions (source of truth; see below),
- `notation.md` — this skill's notation catalog.

If a rule has no source, label it: "General best practice; not in the references."

## Inherited rules (carry over unchanged)

These mechanical rules are audience-independent. When the reference root
resolves, apply them exactly as `enduser-docs` states them, and cite the basename;
read the file when a passage looks like it might violate the rule, and don't
recite from memory. When it doesn't resolve, apply the concerns below as general
best practice and label them so.

| Concern | Files (under the reference root) |
|---|---|
| Active voice, present tense | `style/use-active-voice.md`, `style/present-tense.md` |
| Punctuation | `style/punctuation/apostrophes.md`, `parentheses.md`, `periods.md` |
| Numbers, equations, units | `style/numbers-measurements/numbers.md`, `equations.md`, `units-measurements-dimensions.md`, `percentages-fractions.md` |
| Plurals, modifiers, acronyms | `style/plurals-and-possessives.md`, `style/modifiers.md`, `style/initialisms-and-acronyms.md` |
| Lists, tables, headings, formatting | `format/bullet-points.md`, `tables.md`, `titles-and-headers.md`, `text-formatting.md`, `notes-and-info-boxes.md` |
| Unity term spellings | `terminology/terminology-list.md`, `terminology/unity-features-and-services.md` |

**Inclusive language stays in force,** with or without the library
(`style/inclusive-language/**` where it resolves). It is about people,
not reader skill level — it is not an "accessibility rule" you get to drop here.
Apply it unchanged.

## Inversions and overrides (the point of this skill)

For the user's audience-of-one, these `enduser-docs` rules flip. When you catch
yourself about to apply the left column, apply the right column instead — and cite
`notation.md` where relevant, plus the flipped `enduser-docs` basename when the
reference root resolves. The right column holds without the library.

| Topic | `enduser-docs` rule | `techwrite` rule |
|---|---|---|
| **Ranges** (`ranges.md`) | Spell out; rewrites `(0, 1]` as prose | Prefer interval notation: `[a, b]` closed, `(a, b)` open, `[a, b)` / `(a, b]` half-open. State the half-open convention once if a doc leans on it. |
| **Jargon** (`jargon.md`) | Avoid shorthand ("edge case", "use case") | Technical shorthand is signal — keep it (edge case, use case, idempotent, iff, big-O, invariant). Define only a genuinely novel coinage, once. |
| **Audience** (`tone-voice-and-audience.md`) | All skill levels; bans "etc."/"and so on" | Single expert reader. "etc." / "and so on" are fine when the omitted set is obvious. Skip the democratization framing. |
| **Symbols** | Words over symbols | Prefer symbols, inequalities, and logic operators where they compress meaning (`notation.md`). |
| **Person, contractions** (`first-second-and-third-person.md`, `contractions.md`) | Constrained | First person ("I decided…") and contractions are fine in notes and plans. |

**Do not down-convert notation.** Never rewrite `x ∈ [0, 1)` into "x greater than or
equal to 0 and less than 1." That is `enduser-docs`'s house style and the exact
failure this skill exists to prevent. If anything, convert prose ranges *into*
notation.

## Personal conventions (source of truth: `CLAUDE.md`)

The user's global `CLAUDE.md` already defines these — it's the source of truth, so
apply and cite it rather than restating it verbatim. In a review, actively check:

- **Writing Style:** concision first; active voice; present tense; cut filler
  ("in order to"→"to", drop "basically/simply/just/actually/very/note that"); no
  nominalizations (prefer the verb); state the fact, skip preamble and closing
  restatement; resolve references before using "it"/"the real X".
- **Design Question Tracking:** design questions are `### DQ: …` headings with a
  trailing status tag in backticks — `OPEN`, `INVESTIGATING`, `RESOLVED`, `WONTFIX`.
  Flag design questions written as plain prose or missing a status tag.
- **Source File References:** `[Name.cs](relative/path)` for links;
  `` `file.cs:42` `` inline for line-specific refs; verify line numbers against the
  actual source (stale numbers are worse than none); annotate prototype-branch refs.
- **Long Deliverables:** long-form artifacts (audits, migration plans, big reviews,
  retros) go to a file, with only path + brief summary in chat.
- **Code Comments:** comments explain *why*, not *what*; no changelog/history in
  comments; match surrounding density.

## Notation catalog

When you reach for math or logic notation, use `references/notation.md` — it lists
the symbols, the interval/set/logic conventions, and the render-target rules
(plain Unicode for terminals and GitHub markdown; `$…$` / `\(…\)` only where the
target renders math).

## Workflow

Modeled on `enduser-docs`, minus the Unity content model (no page-type selection,
no API doc model). Pick review or write.

### Reviewing an existing doc

1. Read the file end-to-end first — understand its purpose before editing.
2. Sweep the inherited rules, the inversions, and the personal conventions across
   the whole file. Under-reading is how reviews miss real issues; prefer thorough
   over fast.
3. Report each finding as: line number, current content (verbatim, short),
   recommended fix (in a code block so it's copyable), and a one-line "why" with a
   basename citation. Reuse this exact shape — it's what the user already expects:

   ```
   Line 12 — Range written as prose.
   - Current: for counts greater than or equal to 0 and less than the capacity
   - Fix: for counts in `[0, capacity)`
   - Why: prefer interval notation for the user's audience (ranges.md inverted, notation.md)
   ```

   Drop the `enduser-docs` basename (`ranges.md` here) when the reference root
   doesn't resolve.

4. Group findings by severity: structural/correctness first (wrong claim, a DQ with
   no status tag, a stale `file.cs:NN`), then style, then formatting nits. The user
   can stop reading once the rest is minor.
5. If the list is long, end with a summary table.

### Writing a new doc

1. Draft directly in the user's register — terse, active, present tense, notation
   where it compresses. No warm-up.
2. Self-review against the review workflow before handing back.
3. If it's a long deliverable, write it to a file and return path + summary
   (`CLAUDE.md`, Long Deliverables).

## Quality checks

- **Cite a basename for every rule,** from sources that exist on this machine.
  Uncited claims are unverifiable.
- **Don't invent rules.** Label anything outside the references as general best
  practice.
- **Don't down-convert notation** (restated because it's the signature failure mode).
- **Prefer thorough over fast.** Review is mostly recall; missing a real issue is
  worse than spending extra time confirming there isn't one.
