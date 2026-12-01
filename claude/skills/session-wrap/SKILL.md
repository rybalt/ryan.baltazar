---
name: session-wrap
description: Persist session decisions and facts into topic-specific PKM notes, write a reference-style journal entry that links to them and records WIP/branch/PR state, and generate a self-contained continuation prompt for the next session. Use at the end of a work session or when switching contexts.
---

# Session Wrap

Wrap up the current session by extracting significant context and persisting it to the PKM system. Optional arguments: `$ARGUMENTS` can contain topic hints or note paths to focus the scan (e.g., `PROJ-12 myproject`). If no arguments are provided, scan the full conversation.

**Auto mode:** `--auto` in `$ARGUMENTS` (strip it before reading topic hints) runs the wrap unattended — the `SessionEnd` hook invokes it headless, so no user is present to answer. In auto mode:

- Never call `AskUserQuestion` or otherwise wait on the user. Every "ask the user" step below resolves by the auto-mode rule stated in that phase.
- **Nothing to wrap ⇒ write nothing.** If no topic passes the Phase 2 auto filter, or the session's last substantive act was a completed `/session-wrap`, print `Nothing to wrap.` and stop.
- Report errors (e.g. Phase 6) in the Post-Wrap Summary; it goes to the hook's log.
- `--transcript <path>`: the session to wrap is that condensed transcript, not this conversation. Read it in full before Phase 1; every "conversation" below means that file. Tool results in it are truncated. Re-read a file or run `git` only to recover a fact the wrap needs, never to re-investigate.
- `--trigger <session-end|idle|pre-compact>`: what fired the wrap; it goes on the journal's `**Auto-wrapped**` line. Default `session-end`.
- `--since <ISO timestamp>`: an earlier auto-wrap already covered the session up to that time. Wrap only work after it; merge into the topic sections the earlier wrap wrote instead of adding duplicate topics. Nothing after it ⇒ `Nothing to wrap.`
- **Every journal topic has a topic-note home.** Its decisions and facts go into an existing note section, or a new note or section (Phase 3c), never into the journal inline. Operational knowledge (workflow quirks, tool flags, gotchas) counts as facts.
- **Decisions are the user's latest explicit word.** Before recording anything as undecided or listing options, search the transcript for the user's statements on it; a later user statement overrides earlier options. Never invent an open question the transcript doesn't raise.
- **Always dispatch the Phase 1 state capture.** Transcript SHAs, push state, and PR/CI status are stale by definition; take them from `git`/`gh`, and mark any you can't verify as `unverified`. Tell the state-capture agent the auto-mode shell rule below.
- **Shell rule (auto mode, including dispatched agents):** permissions allow only single read-only commands. One command per Bash call: no loops, `export`, `$(…)`, or `cd … &&` chains. Use `git -C <dir> …`; for `gh`, pass the host in the repo, e.g. `gh pr view 868 --repo <host>/<owner>/<repo> --json …`. Read files with the Read tool, not `sed`/`cat`.
- `--pkm <path>`: use `<path>` as the PKM root instead of the one below. `wiki-librarian` still searches the canonical wiki; map each path it returns to the same relative path under `<path>`, and never write outside `<path>`.

**PKM root:** `~/pkm` (a per-machine symlink to the wiki), or the `--pkm` path.

**Wiki config:** read `<root>/_pkm.md` first. It declares the wiki's topic kinds (a table: Kind | Looks like | Notes live in | How to detect) and an "Optional steps" section naming the note-lookup mechanism and any after-write command. Format reference: [pkm-config-example.md](references/pkm-config-example.md). **If `_pkm.md` is missing, the wiki is journal-only:** write the journal entry (Phase 4) and the continuation note (Phase 5), and skip topic notes (Phase 3), `wiki-librarian` lookups and Phase 6. The auto-mode rule that every journal topic has a topic-note home does not apply; decisions reach the continuation note only.

## Phase 1: Scan & Detect Topics

Scan the conversation history for significant topics. Look for:

- **Declared topic kinds** — each kind in `_pkm.md`'s Topic kinds table, detected as its "How to detect" column says and matched to the folder its "Notes live in" column names. Follow any per-kind rule there (for example, what to do when an ID is missing in auto mode).
- **Pull requests** — PRs created, reviewed, or referenced during the session. Detect from `gh pr` commands, PR URLs, or `owner/repo#NNN` references. Use `gh pr view <number> --repo <owner/repo> --json number,title,url,state,headRefName,baseRefName,body` to fetch current metadata for each detected PR.
- **Explicit note references** — File paths or note names mentioned in the conversation. Match to any PKM note.
- **Design topics** — Architecture decisions, ADR discussions. Match to `design/` notes.
- **Unmatched topics** — Significant discussion threads that don't map to existing PKM notes. Flag these separately.

If `$ARGUMENTS` contains topic hints, prioritize those but still scan for additional topics.

For each detected topic, extract seven categories of information:

1. **Decisions & rationale** — Conclusions reached, design questions resolved, approach chosen and why alternatives were rejected.
2. **Discovered facts** — Things learned about codebases, APIs, specs, or runtime behavior that would require re-investigation in a fresh session.
3. **WIP state** — What's in progress, what's blocked, unfinished threads, errors not yet resolved.
4. **Artifacts** — Files created/modified, PRs opened, branches created, commits made.
5. **Branch state** — For each active branch: does it compile, do tests pass, does it need rebasing onto another branch, what commit is it at.
6. **Known issues** — Things that are broken and known about. Compile errors on branches that haven't been rebased, stale API calls after refactors, test failures that need addressing.
7. **User-modified files** — Files the user edited directly (outside of agent tool calls) during the session. These may differ from what the agent last read and should be re-read in the next session.

### Who captures each category

The seven categories split by *source*, and that split decides what to delegate. Categories 1–3 come from the conversation you just had — only the orchestrator lived it, so a subagent can't reconstruct them. Categories 4–5 are mechanically derivable from git/`gh`, and their raw output is noise the orchestrator shouldn't hold.

- **Inline (you write these):** 1 Decisions & rationale, 2 Discovered facts, 3 WIP.
- **Delegate:** dispatch one `Explore` agent (`haiku`) with the repo paths to capture 4 Artifacts (git-derived file/branch/commit lists), 5 Branch state (compiles? tests? commit? needs rebase?), PR metadata (`gh pr view`, feeding the journal's Pull Requests section — a scan signal, not one of the seven), **and the raw signal for the hybrids below** (the changed-files list + any broken-build / failing-test output). It returns a **state appendix** — the facts, not the raw dumps.
- **Hybrid:** 6 Known issues and 7 User-modified files draw on that same dispatch's raw signal, but you finish them: judge which broken-build / failing-test output is a real known issue, and for 7 which changed files were the *user's* edits vs. your own tool calls — a distinction only the conversation carries.

The subagent captures state; it does **not** author categories 1–3 or the continuation prompt — those are the conversation-fidelity anchor (Phases 3 and 5).

**Where each category lands (reference-style):** knowledge — 1 Decisions and 2 Discovered facts — is written **once**, into the topic note (or a project `docs/` file) in Phase 3. The journal (Phase 4) never restates it; it links to the sections that hold it. Session *state* — 3 WIP, 4 Artifacts, 5 Branch state, 6 Known issues, PRs, next steps — has no other durable home, so it lives in the journal. The continuation file (Phase 5) is the one deliberate duplicate: it must stand alone when piped into a fresh session.

Match detected topics to existing PKM notes with the **`wiki-librarian`** skill (`locate` — it owns the lookup `_pkm.md` names, such as a manifest, and the folder taxonomy) rather than searching by hand.

## Phase 2: Confirm Targets

Present the detected topics to the user for confirmation using `AskUserQuestion` with `multiSelect: true`.

Each option should include:
- The topic name/ID
- The matched PKM note path (or "new note needed" if unmatched)
- A one-line summary of what was discussed

Example:

```
Question: "Which topics should be included in the session wrap?"
Options:
- "PROJ-12 — tickets/PROJ-12-sync-retry.md — investigated the retry pipeline"
- "myproject — projects/myproject/architecture.md — reviewed the plugin lifecycle"
- "session-wrap skill (NEW) — no existing note — designed and built the skill"
```

The user can deselect topics they don't want captured and add missed topics via "Other".

After confirmation, if any topic was marked "new note needed" and the user confirmed it, decide on the correct PKM location and filename following PKM naming rules. Do NOT create the new note yet — it will be created during Phase 3 if there is enough substance to warrant it.

### Auto mode: filter instead of confirm

Skip `AskUserQuestion`. Err on the side of saving, but omit outliers:

- **Include** a topic iff it produced ≥ 1 of: a decision, a discovered fact worth not re-deriving, WIP / a next step, or an artifact (file, branch, commit, PR). When unsure whether such a topic matters, include it.
- **Omit outliers** — tangents with none of the above: a one-off lookup or Q&A, a passing mention, a side question answered in a turn or two and never revisited.
- Apply the Phase 3c substance bar unchanged to unmatched topics; an included topic that fails it lands in the journal's state sections only.

Record the result on one line under the journal's title: `**Auto-wrapped** (<trigger>) — omitted: <topic>, <topic>` (`omitted: none` if none), so the user can recover a dropped topic.

## Phase 3: Update Topic Notes (content first)

Write knowledge into its permanent home **before** the journal, so the journal can link to the exact sections. For
each confirmed topic, the home is the matched PKM note; a project's own `docs/` (Planning/Research/Reviews) also counts
when the session already wrote the content there — link it rather than copying it into the wiki.

### 3a: Merge into structured sections

Read the existing note. Make targeted updates:

- **Decisions & facts (categories 1–2)** — merge them into the note's structure: update the section that describes the
  thing (rewrite a stale design description rather than appending a contradicting one), add a new section when the
  topic has no home yet.
- **Resolve DQs** — If the session resolved a design question marked `OPEN`, update its heading tag to `RESOLVED` and add a brief resolution summary below it.
- **Add new DQs** — If the session raised new open questions, add them as `### DQ: <question>? \`OPEN\`` headings.
- **Update frontmatter status** — If the note was `draft` and enough substance was added to consider it reviewed, update to `active`. Only do this if the session added significant, verified content.

### 3b: Append session log entry

Check if a `## Session Log` section exists at the bottom of the note. Match the note's existing log order
(newest-first or oldest-first) — check before inserting.

**If it exists**, add a new dated subsection:

```markdown
### YYYY-MM-DD
- Brief summary of what was done/learned, pointing at the section(s) updated above
```

**If it does NOT exist**, create it:

```markdown
## Session Log

### YYYY-MM-DD
- Brief summary of what was done/learned
```

### 3c: New notes for unmatched topics

For confirmed unmatched topics that warrant a new note:

- Create the note in the correct PKM directory with proper frontmatter
- Populate with the session's findings (not just a stub)
- Include a `## Session Log` section with today's entry

Only create a new note if there is genuine substance. A topic that was briefly mentioned but not deeply explored
needs no note — record it in the journal's state sections only.

After 3a–3c, collect each updated section's heading and approximate line (`rg -n '^#' <note>`) for the journal links.

## Phase 4: Write Journal Entry (reference-style)

**Target file:** `journal/YYYY-MM-DD.md` using **today's date**. NEVER
reuse a journal file from a previous date — even if session-begin loaded
an earlier entry, the wrap always creates or appends to today's file.
Sessions can span multiple days; say so in one line under the title.

The journal is an **index + state log**: it points to where the session's knowledge now lives and records the state
that has no other home. It does **not** restate decisions or facts — that duplication is what this format removes.

### If the file does NOT exist yet

Create it with this structure:

```markdown
---
title: "Session Log — YYYY-MM-DD"
created: YYYY-MM-DD
status: active
tags: [session-log]
---

# Session Log — YYYY-MM-DD

## Topic: <topic name>

**Related:** [note-name.md → "Section heading"](../relative/path) (~Lnn) | <topic-kind ID or name>

### Where the content lives
- <what was decided/learned, as a short label> → [note.md](../relative/path) "Section heading" (+ its YYYY-MM-DD Session Log entry)
- Project docs: `docs/Planning/<plan>.md`, `docs/Research/<doc>.md`, `docs/Reviews/<review>.md`
- Memories saved: `<memory-name>`

### Pull Requests
- [PR title](PR URL) — `owner/repo#NNN` — status, branch, one-line current state

### Work in Progress
- What's in progress, blockers, unfinished threads

### Artifacts
- Files/branches/commits/backups that matter for resuming (not a full change list)

### Branch State
- `branch-name` `sha` — compiles/broken, tests pass/fail, needs rebase onto X, pushed or not

### Known Issues
- Things that are broken and known about

### Next Steps
1. Concrete next action

<!-- repeat ## Topic sections for each confirmed topic -->

## Continuation Prompt

```prompt
See journal/_continuations/YYYY-MM-DD.md.
```
```

### If the file ALREADY exists (multi-session day)

Read the existing file. Append new `## Topic` sections after the last topic section and before `## Continuation
Prompt`; keep that pointer block last.

### Style rules for journal entries

- **No Decisions / Discovered Facts sections.** If something is worth keeping, it went into a note in Phase 3; the
  journal links to it. A one-clause label on the link is fine; a restated paragraph is not.
- Omit empty sections.
- Keep bullet points concise — one line each.
- Use relative paths for all inter-note links (relative to `journal/`); anchor on heading text plus `~L` hints.
- The `Related:` line links to the topic's primary note section and lists the IDs or names of the topic kinds it matched (from `_pkm.md`) as plain text.

## Phase 5: Write Continuation Prompt File

The orchestrator writes this from the session — it is the conversation-fidelity anchor and is never delegated. The "do not re-litigate" decisions it carries must land verbatim, and only the orchestrator holds that context.

This is the **one place** decisions are repeated outside their notes: a resumed session reads this file cold, so it
must be self-contained. Point at notes for depth, but state the do-not-re-litigate decisions inline.

**Target directory:** `journal/_continuations/`
**Target file:** `journal/_continuations/YYYY-MM-DD.md`

If the file already exists (multi-session day), overwrite it with a merged
continuation that incorporates context from the existing file and the new
session. The continuation prompt should reflect the cumulative state across
all sessions that day — there is no value in keeping stale or duplicate
continuations.

Create the directory if it does not exist.

**Content:**

```markdown
---
title: "Continuation — YYYY-MM-DD"
created: YYYY-MM-DD
tags: [continuation]
---

You are continuing a previous session. Here is the context you need:

<for each topic:>
## <topic name>
**Status:** <in-progress | blocked | completed>
**Related notes:** <PKM note paths + section headings to read; project docs paths>

<2-3 sentence summary of current state>

**Key decisions already made (do not re-litigate):**
- <decision>

**Open PRs:**
- [PR title](URL) — `owner/repo#NNN` on branch `branch-name` — <draft/open/changes-requested/approved>

**Branch state:**
- `branch-name` `sha` — <compiles/broken>, <tests pass/fail>, <needs rebase onto X>, <pushed?>

**Known issues:**
- <things that are broken and known about>

**User-modified files:**
- <files the user edited directly that may differ from what the agent last saw — read these fresh>

**Next steps:**
1. <concrete action>
</for each topic>
```

This file is designed to be piped into a new Claude Code session:
```
cat journal/_continuations/YYYY-MM-DD.md
```

## Phase 6: Run the After-Write Command

Only if `_pkm.md`'s Optional steps name an after-write command (for example `python3 _scripts/gen-manifest.py`, which regenerates `_manifest.json`): run it from the PKM root. Otherwise skip this phase.

Verify the command completes successfully. If it fails, report the error to the user.

## Post-Wrap Summary

After writing the notes, journal and continuation files, do NOT repeat their contents in chat. The Post-Wrap Summary below is the only chat output for the wrap.

After all phases complete, present a brief summary:

```
Session wrap complete.

Journal:     journal/YYYY-MM-DD.md (N topics, reference-style)
Continuation: journal/_continuations/YYYY-MM-DD.md
Updated:     <list of modified PKM notes>
Created:     <list of new PKM notes, if any>

To resume in a new session:
  cat journal/_continuations/YYYY-MM-DD.md
```
