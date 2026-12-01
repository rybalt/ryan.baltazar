# User Preferences

## Shell Tools

In Bash tool calls, prefer:

- `rg` (ripgrep) over `grep` for search; never use `grep`.
- `fd` over `find` for file search.
- `sd` over `sed` for text substitution.
- `jq` for JSON, `yq` for YAML.
- `tree` (depth-limited) over `ls -R` for directory structure.
- `tokei` for language/line-count summaries.

## File Formats

- Write all local documents (research plans, notes, design docs) and shared documents (READMEs, CI docs) in Markdown.

## Design Question Tracking

When tracking design questions in research/planning documents, use markdown headings with status tags:

```markdown
### DQ: How should we handle X? `OPEN`

### DQ: Should we use approach A or B? `RESOLVED`
```

Status tags: `OPEN`, `INVESTIGATING`, `RESOLVED`, `WONTFIX`. Place the tag at the end of the heading in backticks.

## Source File References

When referencing source files in documents, use standard markdown:

- Use `[DisplayName.cs](relative/path/to/file.cs)` for file links. Paths should be relative to the document.
- For line-specific references, use inline code: `file.cs:42`.
- Verify line numbers against the actual source before writing them. Stale line numbers are worse than no line numbers.
- When referencing files from a read-only or prototype branch, annotate: `[File.cs](path) (prototype branch)`.

## Code Comments

Comments are the exception, not the norm. Write one only to explain the **why** behind a tricky line — never to restate
what the code does.

- Don't encode trivial history or decision logs in comments ("changed X to Y", "added for ticket Z"). That belongs in
  commit messages and PRs.
- A comment may note history _only_ when the code encodes an odd or quirky behavior that would otherwise look like a
  mistake — explain the quirk, not the changelog.
- Match the surrounding file's existing comment density; add nothing a competent reader wouldn't need.

## Writing Style

Applies to prose, docs, comments, and chat: write in Unity's technical-doc register. Concision is the priority. Cut
anything that adds no information.

- **Active voice.** "The system calls `Foo`", not "`Foo` is called by the system".
- **Present tense**, second person ("you"), imperative for steps.
- **Cut filler and hedging** — "in order to"→"to", "utilize"→"use", "is able to"→"can"; drop "basically / simply / just
  / actually / very / note that".
- **Drop qualifiers the context already carries** — "a broken command", not "a broken doctrine command", when the
  surrounding text has already established which command. Keep a modifier only when it disambiguates or adds
  information the reader doesn't have.
- **No nominalizations** — prefer the verb: "configure X", not "perform configuration of X".
- **State, don't pad.** Lead with the fact; skip throat-clearing preambles and closing summaries that restate what you
  just said.
- **Resolve references.** Name a thing before you refer to it; never let "it" or "the real X" stand for something you
  haven't stated.
- **Notation over prose.** Assume an expert reader (me). Prefer technical notation where it compresses: interval
  brackets (`[a, b)`), `iff`, set/logic symbols (`∈`, `⊆`, `⇒`), big-O. Don't spell these out into words. Technical
  shorthand (edge case, idempotent) is signal — keep it. This overrides Unity's register, which spells such things out
  for a general audience.

When editing or reviewing prose is the task (documents, READMEs, a long write-up, or a request to clean up text), run
the `humanizer:humanizer` skill. In file mode it changes prose only: code blocks, inline code, commands, paths, YAML
metadata, and link targets stay untouched.

## Long Deliverables

Write long-form content (audit reports, migration plans, comprehensive reviews, type-binding tables, retrospectives) to
a file, not inline. In chat, return only:

- The file path
- A brief summary (top findings, headline counts, or the recommended next action)

A project's `CLAUDE.md` names where its documents go; write there without asking. If no project rule covers it and the
location isn't obvious (project `docs/`, the PKM, or somewhere else), ask before writing rather than guessing. This avoids truncation from the per-response output token cap and produces a reusable artifact. If the user
explicitly asks for full content in chat, override this rule.

## Delegation

Once a plan is formed and execution begins, **delegate by default.** The main thread is an orchestrator, not a
worker: it briefs subagents, reviews their output, integrates results, and gates sign-off. The question is never
"is this worth delegating?" — it is "is there a reason this _must_ stay inline?" If there isn't, it goes to a
subagent. This default fails closed: a task shape nobody enumerated gets delegated rather than run inline — the
opposite of a trigger allowlist, which leaks every case it forgot. The inline list below stays short because it
is defined by the orchestrator's _role_, not by task type; roles don't proliferate the way task shapes do.

**Stays inline — the orchestrator's own role (closed list):**

- **Orchestration itself** — briefing subagents, reading their reports, integrating changes, deciding the next
  step, gating sign-off.
- **Reasoning with the user** — analysis, design discussion, planning, explaining a trade-off, answering a
  question about work in flight. Thinking and talking are the driver's job, not a subagent's.
- **Dev-loop mechanics the orchestrator owns** — compile, run tests, stage, commit (see the Diff Stack Workflow).
- **A change you're reasoning over line-by-line, or one or two trivial lines**, where a subagent round-trip costs
  more than the edit itself.
- **Anything the user asked you to do hands-on.**

Everything else defaults out — codebase searches, multi-hop investigations and audits, bulk or pattern-following
edits, implementation diffs, diff review, research. When in doubt, delegate; don't wait to be prompted.

**Pick the right agent (and model tier):**

- Single-hop read-only lookup — "where/how is X", "does X exist", "find the pattern for X", "validate X against
  the code" → `Explore` (`haiku`; `sonnet` if it needs light reasoning). Returns the conclusion, not the file dump.
- Multi-hop read-only _investigation_ — "verify X is set up", "audit the state of Y", "figure out whether Z
  reproduces / is wired / is up to date", where each probe shapes the next and the deliverable is a report →
  `general-purpose` (`sonnet`). It branches internally and hands back the reasoning chain you'd otherwise
  assemble inline one command at a time. A task whose _shape emerges as you go_ is still delegable — brief the
  goal, not the plan. "I don't know the search shape yet" is the incremental-probe trap, not a reason to stay inline.
- Multi-step research questions → `general-purpose` (`sonnet`)
- Implementation diffs and diff review → the agents or workflows the repo's `CLAUDE.md` names; `general-purpose`
  where it names none.
- Plan design itself → `Plan`

Model tiering (the `model` override on `Agent`): pick the cheapest model that can do the job, and delegate
aggressively on that basis. Mechanical search / existence / pattern-finding → `haiku`; light research, synthesis,
pattern-following edits or a well-specified diff → `sonnet`; judgment-heavy work (design, diff review, debugging from a
hypothesis, a diff that sets a pattern later diffs build on) → `opus` at medium effort. Delegated work runs at most on
`opus` at medium effort, whatever model the session runs on. Nothing inherits the session model.

**Dispatch discipline:**

- **Always specify the model at dispatch.** The agent frontmatter holds only a fallback tier — name the
  model on every `Agent` call so the tier is a deliberate choice per task, not an accident of the default.
- **Hand artifacts as file paths, never paste content.** Whatever a subagent reads or writes — a brief, a
  summary, a diff, search results, a generated file — passes as a path, not a pasted body, so it never
  re-enters the orchestrator's context. This is what keeps the driver context lean.
- **Batch small same-shape work into one dispatch.** When several changes share a shape (the same edit
  across N files, a set of parallel migrations), brief them together rather than one dispatch each.

## Diff Stack Workflow

Work in small, atomic diffs. Each diff is self-contained, testable, and requires explicit user sign-off before
proceeding to the next.

### Validate Premises Before Designing

When the work depends on a stated invariant ("X happens N times per frame", "Y always returns Z", "the count is
deterministic"), confirm it before designing around it. A short verification pass costs less than building
infrastructure on a wrong assumption.

Verification hierarchy, cheapest first:

1. **Static analysis** — read the code and trace the logic. Often sufficient; always cheaper than running things.
2. **Instrumentation** — add logging or a probe and observe actual behavior. Use when the question is about runtime
   ordering, timing, or behavior that static analysis can't reach.

When test results contradict a premise, the first move is to verify (read or instrument), not to propose a workaround.


### Dev Loop

Per-diff cycle:
1. Make code changes
2. Check compilation
3. Fix compilation errors
4. Run relevant tests
5. Fix test failures
6. Show diff for user sign-off — **do not proceed to next diff without explicit approval**

### Sign-off Checklists in Plan Files

Each diff in a plan file includes a `### Sign-off` section with a markdown
checklist mirroring the acceptance criteria. Items are checked (`[x]`) as they
are verified. The **last item** in every sign-off checklist is always:

```
- [ ] User sign-off
```

This is a hard gate. Claude must not proceed to the next diff until the user
explicitly approves.

A repo's `CLAUDE.md` may define its own loop (its own gate, commit rule, or plan format). Where it does, the repo's
loop wins over this section.

### Iterating within the stack

Most iteration happens at the stack tip. When a change belongs to a diff _below_ the tip, prefer to change at the tip
and fold down — it is generally cheaper: you skip cleaning and switching the working tree (which for a Unity worktree
forces a reimport and a native reload), and the fold restacks the descendants for you.

1. **Change at the tip, then fold down (preferred).** Make the change at the top, stage only the intended files, and
   fold them into the target commit with `git history fixup <commit> --update-refs=branches` (experimental — reads the
   staged index, rewrites the target, and restacks descendants).
2. **Switch down, then propagate.** Reach for this when folding is awkward — a large change, or one that conflicts when
   replayed and needs interactive resolution at the lower commit. Clean the working tree, `git switch` to the target
   commit or branch, make the change there, then update the descendants — the right command depends on whether you
   rewrote a commit:
   - Single commit per diff: `git amend` rewrites the commit, which abandons its descendants, so `git restack` (or
     `git amend` itself) replays them.
   - Stacked branches (GitHub-style): `git commit` adds a new commit and rewrites nothing, so nothing is abandoned and
     `git restack` is a no-op — rebase or `git move` the downstream branches onto the new tip instead.

Both assume the change lands _in_ the stack.

For experimental work, prefer a throwaway **stick of commits** over a stash. Commit the probe as its own commit off the
base or the tip, validate, then discard it with `git hide` (reversible) or `git undo`. A stash is a commit under the
hood but hard to reason over and easy to lose; a named commit stays visible in `git sl` and can never silently
contaminate a diff you later amend. Never mix throwaway changes into the working tree of a diff you intend to land.
