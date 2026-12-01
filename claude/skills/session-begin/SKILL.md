---
name: session-begin
description: Resume work from a previous session by loading PKM journal context, verifying state, and priming code understanding. Use at the start of a new session or when picking up previous work. Complement to session-wrap.
---

# Session Begin

Resume a previous session's context. Optional arguments: `$ARGUMENTS` can specify a topic to focus on (e.g., `PROJ-12`, `myproject`, or a free-text topic name). If no arguments are provided, the skill will present available topics from the most recent session wrap.

**PKM root:** `~/pkm` (a per-machine symlink to the wiki).

**Wiki config:** read `<root>/_pkm.md` first; it declares the wiki's topic kinds and its optional lookup mechanism (format: `session-wrap`'s `references/pkm-config-example.md`). **If `_pkm.md` is missing, the wiki is journal-only:** read the journal entry and the continuation note, and skip `wiki-librarian` lookups and topic-note loading. Phase 1 then resolves a topic argument itself, scanning `journal/*.md` `## Topic:` headings newest-first, and Phase 4 loads only the continuation's source files.

## Phase 1: Find Most Recent Session Wrap

**If `$ARGUMENTS` names a topic,** resolve the wrap by topic, not recency: use the **`wiki-librarian`** skill's journal-time query — "the most recent journal *containing* topic X." A newer session may have superseded that topic on the timeline, so the newest wrap often isn't the one you want. Resume from the journal it returns.

**Otherwise** (no topic given), locate the most recent journal entry by walking backwards from today's date:

1. Check `journal/YYYY-MM-DD.md` for today's date.
2. If not found, decrement the date and check again.
3. Continue until a journal entry is found or 30 days have been checked (if nothing found in 30 days, tell the user and stop).

Also check for the corresponding continuation prompt file in `journal/_continuations/`. If multiple exist for the same day (e.g., `YYYY-MM-DD.md`, `YYYY-MM-DD-2.md`), use the highest-numbered one (most recent session).

Read both the journal entry and the continuation prompt file.

## Phase 2: Select Topic

### If `$ARGUMENTS` specifies a topic

Match the argument against the `## Topic:` sections in the journal entry. If a match is found, select it. If no match, tell the user what topics are available and ask them to clarify.

### If no arguments provided

Present all open topics from the journal entry using `AskUserQuestion` with `multiSelect: true`.

Each option should include:
- The topic name
- Its WIP status (in-progress / blocked / completed)
- A one-line summary from the journal entry

Pre-select topics that are relevant to the current working directory (match repo paths from the continuation prompt against `$CWD`), but show all topics equally.

## Phase 3: Verify State

For each selected topic, verify that the state described in the continuation prompt is still current. Check each category and report discrepancies.

**Delegate this phase.** The checks below are mechanical git/`gh`/`ls` probes whose raw output (branch lists, `git status` dumps, LFS smudge noise) would otherwise land in the orchestrator's window when all you need back is the discrepancy report. Dispatch an `Explore` agent (`haiku`; escalate to `general-purpose` on `sonnet` only if a check needs judgment, e.g. deciding whether a branch genuinely needs a rebase) with the continuation-prompt file path, briefed to run 3a–3c against every branch, PR, and file the continuation names. 3a–3c are the subagent's checklist; what comes back is the 3d report.

### 3a: Branch state

For each branch mentioned in the continuation prompt:

```bash
# Does the branch exist?
git branch --list <branch-name>
git ls-remote --heads origin <branch-name>

# What's the current commit? Has it moved since the wrap?
git log --oneline -1 <branch-name>

# Does it need rebasing?
git merge-base --is-ancestor <base-branch> <branch-name>
```

If a repo path is mentioned in the continuation prompt and differs from `$CWD`, check that repo too:
```bash
git -C <repo-path> branch --list <branch-name>
```

### 3b: PR status

For each PR mentioned in the continuation prompt:

```bash
gh pr view <number> --repo <owner/repo> --json state,title,mergedAt,reviews,statusCheckRollup
```

Report:
- PRs that were merged since the wrap
- PRs with new review comments or status changes
- PRs where CI checks have changed state

### 3c: File changes

For each file listed under "User-modified files" or "Artifacts" in the continuation prompt:

```bash
# Check if files still exist
ls <file-path>

# Check if they've been modified since the session wrap date
git log --since="<wrap-date>" --oneline -- <file-path>
```

### 3d: Report discrepancies

Present a brief report of anything that changed since the wrap:

```
State verification:
  ✓ Branch feature/hand-joints exists, at abc1234
  ✗ PR #42 was merged since last session
  ✓ No unexpected file changes
  ! Branch needs rebase onto main (3 commits behind)
```

If everything matches, say so briefly and move on. This report is the subagent's **only** return value — it must not echo raw `git`/`gh`/`ls` output.

## Phase 4: Load Context

**Load gate.** Load context **only for the topics selected in Phase 2** — by `$ARGUMENTS`, or by the user's pick
when there are no arguments. Never follow links, read notes, or dispatch a locate for a topic that wasn't selected,
even if the journal links to rich material for it; unselected topics get only the Phase 4c one-liner. If selection
is ambiguous, ask (Phase 2) rather than loading speculatively.

Phase 4 splits into **locate** (find which sections and files hold the context worth loading) and **load** (pull them into the orchestrator's window). Locate is search, and its cost is the skim, not the payload — pulling 40 lines out of a 500-line note means reading the 500 to find them; delegate that skim. Load is the opposite: the loaded context *is* this skill's deliverable, so it stays inline at full fidelity. The subagent never summarizes a section — it points, and the orchestrator reads the real text.

### 4a: Locate (delegate)

Dispatch an `Explore` agent (`haiku`) and have it invoke the **`wiki-librarian`** skill in `locate` mode for the selected topics. Seed it with:

- **Reference-style journals** (from 2026-10-26 on): the topic's `### Where the content lives` links. They already name
  the note **and section** where the session's decisions and facts were written, so they are the primary manifest
  seed; the locate pass confirms headings, refreshes `~L` ranges, and adds the orienting `_index.md` sections.
  Project `docs/` paths listed there (Planning/Research/Reviews) are loadable sources too.
- The topic's `**Related:**` note paths and the repo paths from the continuation prompt.
- **Older journals** (pre-2026-10-26) carry `Decisions & Rationale` / `Discovered Facts` inline; read those sections
  from the journal itself instead of expecting links. `wiki-librarian` owns the PKM search recipe and the manifest contract: it returns a **load manifest** of `path → heading + ~range + one-line why` coordinates over the topic's notes and their orienting `_index.md` sections — anchored on heading text (ranges drift), coordinates not prose. That manifest is what replaces reading a note top-to-bottom.

Source files — the continuation's "Artifacts" and "User-modified files" — are **not** manifest entries: the continuation already names them, so the orchestrator reads them directly in 4b.

### 4b: Load (inline)

Read the manifest into the orchestrator's window — this is the context-priming step, inline by design:

- **Manifest sources (notes + `_index.md`):** `Read` each entry at its heading — use the range as a hint but confirm the heading, since ranges drift. You get the real text, verbatim, without the surrounding note.
- **Source files:** read whole. You're likely to edit these, and the continuation already named them, so they never needed a manifest entry.

### 4c: Sidebar — other open threads

For topics NOT selected, **gather** a brief one-liner each — don't print them here; they render once, at the end of the Phase 5 briefing. A lossy one-liner is correct: you never act on a sidebar topic without first selecting it (which triggers a full 4a/4b load). Source it from the journal entry's `## Topic` heading plus its `Work in Progress` / `Next Steps` bullets, already read in Phase 1 — no extra loading, and never follow its `Where the content lives` links (load gate).

## Phase 5: Present Session Briefing

After all context is loaded, present a concise briefing. Take **Key decisions** from the continuation file (reference-style journals no longer list them; the loaded note sections give their detail):

```
Session resumed from YYYY-MM-DD wrap.

## <Topic Name>

**Status:** <in-progress | blocked>
**Branch:** `branch-name` on <repo> — <compiles/broken>, <ahead/behind base>
**PR:** owner/repo#NNN — <state>

**Where you left off:**
<2-3 sentences summarizing the WIP state from the continuation prompt>

**Key decisions (do not re-litigate):**
- <decision>

**Known issues:**
- <issue>

**Next steps:**
1. <action>
2. <action>

---
Other open threads (not loaded):
  • <topic> — <one-liner status>
```

After the briefing, ask:

```
Ready to start on the next steps, or do you want to adjust the focus?
```

## Notes

- This skill is the complement to `session-wrap`. The two form a session lifecycle: `session-wrap` persists context, `session-begin` restores it.
- The continuation prompt file (`journal/_continuations/YYYY-MM-DD.md`) is the primary source of truth for resumption: it carries the do-not-re-litigate decisions inline. The journal entry is an index (reference-style, from 2026-10-26) into the notes that hold the detail — follow its links only for selected topics.
- If the continuation prompt references repos that are not accessible from the current machine (e.g., paths that don't exist), skip those checks and note them as unverifiable.
- The skill should be fast. The Phase-3 subagent parallelizes its probes (branch, PR, and file checks run concurrently); the orchestrator just dispatches the verification and moves on.
