---
name: session-retro
description: >
  Run a workflow retrospective on the current session: what went well, what
  went poorly, how to codify wins and fix failures, and which workflow pieces
  should become skills or subagents. Writes a dated retro note to the PKM.
  Use when the user asks for a retro, retrospective, or post-mortem on a
  session, asks "what went well / what went poorly", wants to evaluate the
  autonomy-roadmap phase gates, or finishes a large piece of work and wants
  process improvements captured. Complements session-wrap: wrap captures
  state for continuation; retro analyzes process for improvement.
---

# session-retro

**Output file:** `~/pkm/retros/YYYY-MM-DD-<slug>.md` (`~/pkm` is a
per-machine symlink to the wiki; today's date, kebab-case slug for the
session's theme). If the wiki has a CLAUDE.md, it defines the `retros/`
category and naming rule.

**Wiki config:** read `~/pkm/_pkm.md` first; its "Optional steps" name any
after-write command. **If `_pkm.md` is missing, the wiki is journal-only:**
still write the retro (it links to the journal), and skip the after-write
step in Phase 4.

## Phase 1: Carry forward prior actions

List existing retros (`ls retros/`) and read the most recent one. Collect its
unchecked `## Actions` items. In the new retro, report each as done (check it
off in the old file), still open (carry it into the new Actions list), or
dropped (say why).

## Phase 2: Scan the session

Scan the full conversation for wins and failures across these lenses:

- Delegation: what went to subagents vs the main thread, and whether that
  matched the Delegation rules; respawn vs continuation; brief quality.
- Verification: premises validated before building on them; assertions made
  without evidence; cheap checks that paid off or were skipped.
- Tooling: scripts/skills used or built; manual sequences repeated more than
  twice (codification candidates).
- Communication: corrections from the user; questions the user had to ask
  that the output should have answered.
- Artifacts: placed in the right repo/layer (script vs skill vs CLAUDE.md vs
  wiki note vs memory); anything duplicated or orphaned.

A finding needs a concrete consequence (time lost, wrong output, user
correction) or a concrete payoff. Skip generic observations.

## Phase 3: Write the retro

Use this structure (the most recent retro in `retros/`, if any, is the
exemplar):

```markdown
---
title: "Retro — <theme> (<date range>)"
created: YYYY-MM-DD
status: active
tags: [retro, workflow, ...]
---

# Retro — <theme>

Scope: <one sentence, comma-separated list of the session's work>. Journal:
[link](../journal/YYYY-MM-DD.md).

## Prior actions
<status of carried-forward items, if any>

## What went well
1. **<pattern>.** <what happened, one or two sentences>
   *Codify:* <smallest codification that captures it>

## What went poorly
1. **<failure>.** <what happened and root cause, one or two sentences>
   *Fix:* <action> — or *Fix (done):* / *Fix (open):*

## Skill candidates
<stem sentence introducing the table>
| Candidate | Encodes | Verdict |

## Subagent candidates
<stem sentence>
| Candidate | Purpose | Verdict |

## Actions
- [ ] <imperative action naming its target file or repo>
```

Rules for content:

- **Pick the smallest codification.** Order of preference: CLAUDE.md rule <
  script < skill < subagent. A one-line rule that prevents the failure beats
  a skill that wraps it.
- **Codify on the second occurrence, not the first.** A pattern seen once is
  a journal note; seen twice, it earns a skill or rule. Verdicts like "build
  at the second occurrence" are valid.
- **Every action names its target** (which file, which repo) so it is
  executable without re-deriving context.
- Skill-vs-subagent test: skills encode judgment and procedure for the main
  thread; subagents isolate heavy context (many file reads, build output) and
  return verdicts. If the work's output is large but its conclusion is small,
  it wants a subagent.

Style: Unity technical-doc register. Imperative sentence-case headings with
no special characters, stem sentences before tables, short table cells with
rationale in prose, no arrow chains, no casual verbs, no meta-commentary.

## Phase 4: Finish

1. If `_pkm.md` names an after-write command (for example
   `python3 _scripts/gen-manifest.py`), run it from the PKM root.
2. Chat output: file path, one-line theme, the top win, the top failure, and
   the Actions list. Do not repeat the full document.
3. The retro file is uncommitted — remind the user to stage it with their
   other PKM changes.
