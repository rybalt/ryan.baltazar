---
name: wiki-librarian
description: Search the personal PKM/wiki and auto-memory for prior analysis, decisions, facts, tickets, and note locations. Use it two ways. (1) Recall — "where did I decide X", "is there a note on Y", "what's the ticket for Z", "which journal covered topic W". (2) Check-before-you-dig — BEFORE researching any topic from scratch, and before reading source to understand how a subsystem, API, feature, or ticket works, query the wiki first: a prior session may have already analyzed it and written it up, so loading that note beats re-deriving it from code. Two modes: `locate` returns a coordinate manifest (path + heading + range) of wiki note sections; `answer` returns a short cited answer across the wiki AND the auto-memory store. Invoke it proactively before hand-searching the PKM, before code-spelunking a topic that might be documented, or before answering a "what did I/we decide or learn about …" question from memory; session-begin and session-wrap also dispatch it. Read-only — it points at sources, it never paraphrases their content in their place.
---

# Wiki Librarian

Find things in the knowledge base and hand back **pointers or a short cited
answer** — never a summary standing in for the source. The whole value is that a
caller can trust what comes back to be either the real coordinates of the content
or a bounded, cited fact — so it can load the real text itself and reason over it.

**PKM root:** `~/pkm` (a per-machine symlink to the wiki: `journal/`, any
topic-kind folders, per-dir `_index.md`).
**Wiki config:** read `<root>/_pkm.md` first. It declares the topic kinds (Kind |
Looks like | Notes live in | How to detect) and, under "Optional steps", the lookup
mechanism (for example a `_manifest.json` index). **If `_pkm.md` is missing, the
wiki is journal-only:** search `journal/` (and `_continuations/`) with `rg` and
auto-memory, and skip the index and taxonomy steps below.
**Auto-memory store:** per-project, at `~/.claude/projects/<munged-cwd>/memory/`,
where `<munged-cwd>` is the session's working directory with `/`, `_`, and `.`
replaced by `-` (e.g. `/Users/me/src/my_repo.v2` →
`-Users-me-src-my-repo-v2`). If that exact dir is absent, glob
`~/.claude/projects/*/memory/` and pick the closest match to the cwd. One fact per
file, indexed by `MEMORY.md`. Searched by `answer` only.

## Two modes

Pick the mode by **what the caller will do with the result**: if they'll open or
load the sections (resuming work, "which notes cover X") → `locate`; if they want a
specific fact stated back ("where did I decide X", "what version, and why") →
`answer`. When it's genuinely ambiguous, default to `locate` — it's lossless and the
caller can always ask a follow-up `answer`.

### `locate` (query → manifest) — wiki notes only

Return coordinates, not prose. Each entry:

```
<path> → "<section heading>" (~L<start>-<end>) — <one-line why it matters>
```

Anchor on the **heading text**, not the line numbers — headings survive edits,
ranges drift, so the range is a hint for a targeted read and the heading is the
real key. Derive each range by reading the note's headings (`rg -n '^#' <file>`) —
never guess line numbers. List the sources worth loading; do not summarize their
content. This is the contract session-begin Phase 4a depends on.

Manifests are wiki-only: a coordinate range is structural to a multi-section note.
The auto-memory files are one-fact-each, so a manifest over them adds nothing —
if a memory is relevant, surface it through `answer`.

### `answer` (query → cited answer) — wiki + auto-memory

For a specific question ("what did I decide about X", "what version, and why").
Return **≤2 sentences**, then a `Cites:` line naming the `path:"heading"` source(s)
the answer came from (memory files, being one fact each, are cited by path alone).
Search the PKM and the auto-memory store; a fact living only in memory still
counts. Keep it bounded — the tight limit is what keeps this from becoming the
lossy paraphrase `locate` exists to avoid. If nothing supports an answer, say so
(see "Not found") rather than inferring one.

## How to search

Exploit the indexes before brute-forcing full text — they're cheap and precise.

1. **Index first, if `_pkm.md` names one.** An index such as `_manifest.json` at
   the PKM root is the fast path; `_pkm.md` says what it holds. Match there, then
   read the matched directory's `_index.md` for orientation. With no index named,
   `rg` over the wiki (titles, headings, frontmatter `tags`) is the first pass.
2. **Taxonomy.** Route by kind: `journal/` (+ `_continuations/`) for session logs,
   each topic kind `_pkm.md` declares to the folder it names, `design/` for
   ADRs/design notes, `reference/` for durable references.
3. **Full-text fallback.** `rg` over the matched subtree when the index doesn't
   pin it.
4. **Journal-time queries.** "the most recent journal *containing* topic X" → scan
   `journal/*.md` `## Topic:` headings newest-first and return the first match —
   don't assume the topic lives in the newest wrap (a newer session may have
   superseded it on the timeline).
5. **`answer` only — also search auto-memory.** Scan `MEMORY.md` (the one-line
   index) for a relevant pointer, then read the matching `memory/*.md` file.

## Read-only

Never create, edit, or delete anything — including any index file. Index regen,
where `_pkm.md` names it, belongs to session-wrap (Phase 6), not here. Staying read-only is what makes this
safe to invoke anywhere, inline or dispatched.

## Output discipline

- **Emit the result directly** — the manifest lines, or the answer + citations, and
  nothing else. No preamble, no `## Query` / `## Result` scaffolding, no restating
  the request. A caller (e.g. session-begin Phase 4a) parses the output, so wrapping
  it in headers is noise.
- **`locate`: return the most relevant sections, not every match.** Enough to prime
  the work — the handful of sections a person resuming would actually open — not an
  exhaustive dump of every keyword hit. If the caller wants breadth, it will ask;
  default to signal.

## Output examples

**`locate`** — "resume the sync retry bug":

```
projects/myproject/sync-engine.md → "Retry behaviour" (~L53-55) — the double-retry bug + diagnostic hypothesis
projects/myproject/sync-engine.md → "Session Log" (~L63-70) — 2026-08-13: found the bug, built the diagnostic build, awaiting capture
projects/myproject/_index.md → "Notes" (~L15-27) — where the myproject notes sit
```

**`answer`** — "what toolchain must I build myproject with, and why":

```
Toolchain 1.4 — 1.5's ARM64 build segfaults during code generation (PROJ-12).
Cites: memory/myproject-pinned-to-toolchain-1-4.md; projects/myproject/sync-engine.md:"Toolchain".
```

**Not found** — "arkit occlusion perf": return "No PKM note or memory covers that."
Don't invent a pointer.
