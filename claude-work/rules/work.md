# Work machine rules

Loaded on the work machine only, through the `claude-work` module. These add to
`~/.claude/CLAUDE.md`; where they disagree with its Diff Stack Workflow section, these win.

## Knowledge Base

A curated Unity XR/OpenXR PKM lives at `/opt/UnitySrc/repos/rybalt-wiki` — journal, tickets,
package notes, design, and reference notes accumulated across sessions. Before researching
XR/OpenXR code, tickets, or design from scratch — including before diving into source to
understand how a subsystem or API works — check the wiki first with the `wiki-librarian`
skill (`locate` for note coordinates, `answer` for a cited answer). Assume a topic you are
about to investigate may already be analyzed there; dive into code only for what the wiki
does not already cover.

## Diffstack agents

- Implementation diffs from a stacked-diff plan → `diff-coder` (specify model at dispatch; fallback `sonnet`)
- Diff review → `diff-reviewer` (specify model at dispatch; fallback `opus`)

## Diffstack Dev Loop

Per-diff cycle (the orchestrator drives; subagents only implement and review):

1. **Brief and dispatch the implementer.** Slice the diff's plan section into a brief file:
   `gen-task-brief PLAN_FILE DIFF_ID` → `.claude/diffstack/<plan>/diff-<N>-brief.md`. Dispatch `diff-coder`
   with the four-field brief (where the diff fits; the brief-file path; interfaces from earlier diffs;
   ambiguity resolution) **and an explicit model** — paths, never pasted content. diff-coder returns a
   compact status block (`DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT`) with its summary inline
   (files changed, key decisions, self-review, concerns). Read the status.
2. Compile and fix errors. The orchestrator does this — diff-coder never compiles, tests, stages, or commits.
3. Run relevant tests and fix failures.
4. **Package and review.** Build the working-tree review package:
   `gen-review-package .claude/diffstack/<plan>/review-<N>.diff`. Dispatch `diff-reviewer` (compact) with
   the package — the diff-file path, the brief-file path, and any verbatim
   `GLOBAL_CONSTRAINTS` — **and an explicit model**. **The subagent's response is not user-visible — echo the
   verdict block + findings inline before any next action.** If the verdict is `NEEDS_CHANGES` or `REJECT`,
   address the findings (re-brief `diff-coder` per `## Delegation`) and re-run from step 2. Cap at 2 attempts;
   on the 3rd, surface the diff + verdict to the user without further auto-iteration. (For manual review with
   multi-model fan-out, invoke `/diff-review --multi` directly instead — the subagent is single-model only.)
5. **Publish or stop.** Under the acceptance model (the default for a stack), on green + `LGTM` commit the
   diff provisionally and continue — see **Stack Acceptance Model** below. At horizon 1 (or a lone diff),
   this collapses to the hard gate: show the diff + verdict for user sign-off and **do not proceed to the
   next diff without explicit approval.**

### Stack Acceptance Model (run-ahead)

Decouples *publish* (commit) from *accept* (user sign-off). This is the default cadence for a stack;
horizon 1 (below) reduces it to the per-diff gate.

**Kickoff.** Run `diffstack init` once at the base — it sets `refs/diffstack/accepted/<branch>` to the
current tip. The provisional range is `accepted..HEAD`. The `refs/diffstack/*` namespace never pushes and
never shows on GitHub. The `diffstack` workflow runs `init` itself iff the ref is missing and the branch has no
commits beyond its base; otherwise it stops so you review those commits first.

**Publish.** After a diff passes compile + tests (Dev Loop steps 2–3) **and** the verdict is `LGTM`, the
orchestrator commits it provisionally (one commit per diff) and continues to the next — it does NOT stop
for per-diff sign-off. `diff-coder` never commits. The whole provisional range is reversible with
`git reset --hard $(diffstack base)`.

**Leash — stop and request batch review at the FIRST of:**
1. **Verdict gate** — the diff-review verdict ≠ `LGTM`. Leave the tripping diff *uncommitted* in the
   working tree so the user sees it live.
2. **Escalation gate** — diff-coder returns `Status ∈ {DONE_WITH_CONCERNS, BLOCKED, NEEDS_CONTEXT}`.
3. **Premise-failure gate** — a Validate-Premises check contradicts an assumption the plan relied on, or
   diff-coder reports any `Premise violations`.
4. **Checkpoint gate** — the plan marks the diff `checkpoint` (e.g. after an architectural / public-API diff).
5. **Horizon gate** — the provisional count (`diffstack count`) reaches the horizon (default 3).

Gates 1–4 are risk-driven and always fire, so early-catch is preserved on the diffs that matter; gate 5 is
the tunable autonomy knob. The horizon count resets to 0 when the accepted ref advances.

**Batch review at a stop.** Package the provisional range — `gen-review-package "$(diffstack base)" HEAD
<outfile>` (range mode; pass base + HEAD as two args, not `$(diffstack range)` — that single `base..HEAD`
token is read as an OUTFILE) — plus any uncommitted tripping diff, and present the provisional commits with
their accumulated verdicts. Outcomes:
- **Accept all** → `diffstack accept` advances the ref to HEAD; check the covered `User sign-off` boxes.
- **Accept up to diff K** → `diffstack accept <K-sha>`; fold-down/restack the offending diff per
  `### Iterating within the stack`; the provisional commits above it restack.
- **Reject the range** → `git reset --hard $(diffstack base)`.

**Horizon config (three levels, narrowest wins).**
- CLAUDE.md default: `horizon = 3`.
- Per-plan: a `Horizon: N` field in the plan header, and a `checkpoint` tag on specific diff headings.
- Per-session: a user override ("run the whole stack, stop only on a gate", or "stop every diff" = horizon 1).

**Guardrail note.** In this loop the orchestrator commits (provisionally) — a deliberate, scoped relaxation
of the usual "the user stages and commits" guardrail. It is bounded to the diff-stack workflow and fully
reversible via the accepted ref. (Follow-up: update the `feedback_workflow_guardrails` memory post-merge.)

### Sign-off Checklists in Plan Files

Each diff in a plan file includes a `#### Sign-off` section with a markdown checklist mirroring the acceptance criteria.
(`####`, not `###`: `gen-task-brief` ends a diff's slice at the next `###` heading.)
Check items (`[x]`) as you verify them. The **last item** in every sign-off checklist is always:

```
- [ ] User sign-off
```

Under the run-ahead model the acceptance items are checked by the agent as it verifies them, but the final
`User sign-off` item is checked in a **batch** — when the range covering that diff is accepted (`diffstack
accept`), tick every `User sign-off` box the acceptance covers. At horizon 1 it is checked per diff.

### Test Scope in Plan Files

Alongside the `**Test plan** —` prose, each diff declares the automated runs that gate it in a `**Tests** —` line.
The plan author fills it in; plan approval signs it off; nothing chooses test scope at run time.

```markdown
**Tests** — `EditMode: HandTrackingFeatureTests` · `PlayMode mock-runtime: Unity.XR.OpenXR.Tests` · `manual`
```

- Each entry is `<platform>[ mock-runtime]: <filter or assembly>`; an empty filter (`EditMode:`) runs the full suite.
  `mock-runtime` means the run needs a display subsystem (no `-batchmode`).
- `manual` marks diffs whose test plan includes steps only a human can run. The diff gates like a `checkpoint`.
- Place the line inside the `### Diff N` section, before `#### Sign-off`, so `gen-task-brief` carries it into the
  brief and diff-reviewer checks the scope during spec compliance.
- No `**Tests**` line ⇒ full EditMode suite of the touched package, logged as a default.
