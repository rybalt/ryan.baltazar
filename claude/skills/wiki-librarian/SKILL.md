---
name: wiki-librarian
description: Search the personal PKM/wiki (rybalt-wiki) and auto-memory for prior analysis, decisions, facts, tickets, and note locations. Use it two ways. (1) Recall — "where did I decide X", "is there a note on Y", "what's the ticket for Z", "which journal covered topic W". (2) Check-before-you-dig — BEFORE researching any Unity XR/OpenXR topic from scratch, and before reading source to understand how a subsystem, API, feature, or ticket works, query the wiki first: a prior session may have already analyzed it and written it up, so loading that note beats re-deriving it from code. Two modes: `locate` returns a coordinate manifest (path + heading + range) of wiki note sections; `answer` returns a short cited answer across the wiki AND the auto-memory store. Invoke it proactively before hand-searching the PKM, before code-spelunking a topic that might be documented, or before answering a "what did I/we decide or learn about …" question from memory; session-begin and session-wrap also dispatch it. Read-only — it points at sources, it never paraphrases their content in their place.
---

# Wiki Librarian

Find things in the knowledge base and hand back **pointers or a short cited
answer** — never a summary standing in for the source. The whole value is that a
caller can trust what comes back to be either the real coordinates of the content
or a bounded, cited fact — so it can load the real text itself and reason over it.

**PKM root:** `/opt/UnitySrc/repos/rybalt-wiki` (a git repo — journal, tickets,
packages, design, reference, plus `_manifest.json` and per-dir `_index.md`).
**Auto-memory store:** per-project, at `~/.claude/projects/<munged-cwd>/memory/`,
where `<munged-cwd>` is the session's working directory with `/`, `_`, and `.`
replaced by `-` (e.g. `/opt/UnitySrc/Microgestures_XR-10899` →
`-opt-UnitySrc-Microgestures-XR-10899`). If that exact dir is absent, glob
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

1. **Index first.** `_manifest.json` at the PKM root is the fast path — its `notes`
   carry `title`/`tags`/`category`/`ticket`/`package`/`path`, `tickets` are keyed by
   ID, `packages` by name, and `index_files` list `title`/`covers`. Match there,
   then read the matched directory's `_index.md` for orientation.
2. **Taxonomy.** Route by kind: `journal/` (+ `_continuations/`) for session logs,
   `tickets/<ID>` for ticket work, `packages/<pkg>` for package notes, `design/`
   for ADRs/design notes, `reference/` for durable references.
3. **Full-text fallback.** `rg` over the matched subtree when the index doesn't
   pin it.
4. **Journal-time queries.** "the most recent journal *containing* topic X" → scan
   `journal/*.md` `## Topic:` headings newest-first and return the first match —
   don't assume the topic lives in the newest wrap (a newer session may have
   superseded it on the timeline).
5. **`answer` only — also search auto-memory.** Scan `MEMORY.md` (the one-line
   index) for a relevant pointer, then read the matching `memory/*.md` file.

## Read-only

Never create, edit, or delete anything — including `_manifest.json`. Index regen
belongs to session-wrap (Phase 6), not here. Staying read-only is what makes this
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

**`locate`** — "resume the microgesture rotation bug":

```
packages/com.unity.xr.openxr/microgesture-demo-project.md → "On-device status" (~L53-55) — the don/doff 90° arrow-roll bug + diagnostic hypothesis
packages/com.unity.xr.openxr/microgesture-demo-project.md → "Session Log" (~L63-70) — 2026-08-13: found the bug, built the diagnostic APK, awaiting capture
packages/com.unity.xr.openxr/_index.md → "Notes" (~L15-27) — where the openxr package notes sit
```

**`answer`** — "what editor must I build the microgesture demo with, and why":

```
6000.4.0b11 — 6.7a4's mac-ARM64 NativeAOT il2cpp segfaults during --convert-to-cpp (UUM-125068).
Cites: memory/microgesture-demo-ported-to-6.4-uum-125068.md; packages/com.unity.xr.openxr/microgesture-demo-project.md:"Editor / toolchain".
```

**Not found** — "arkit occlusion perf": return "No PKM note or memory covers that."
Don't invent a pointer.
