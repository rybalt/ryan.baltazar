---
title: "PKM config"
tags: [pkm-config]
---

# PKM config

The session skills (`session-wrap`, `session-begin`, `session-retro`,
`wiki-librarian`) read this file from the wiki root before they touch the wiki.
Without it they treat the wiki as journal-only. Every wiki also has these kinds
built in: explicit note references, design topics (`design/`), and unmatched
topics.

This is the work wiki's config: copy it to `<wiki root>/_pkm.md`.

## Topic kinds

| Kind | Looks like | Notes live in | How to detect |
|---|---|---|---|
| Ticket | Jira-style ID: `AXRB-44`, `UUM-72628` | `tickets/<ID>*.md` or `tickets/<ID>/` | Explicit mentions in the conversation, and PR titles and bodies (`gh pr view`). IDs are not reliably in branch names. If the session was ticket-driven but no ID came up, ask the user; in auto mode don't ask, and write `ticket: unknown` on the topic's `Related:` line. |
| Package | `com.unity.*` | `packages/<package-name>/` | Package names mentioned in the conversation, paths, or manifests touched. |
| Pull request | PR URL, `owner/repo#NNN` | The note of the ticket the PR belongs to (`tickets/<ID>*.md`) | `gh pr` commands, PR URLs, `owner/repo#NNN` references. Find the ticket from the PR title or body. |

## Optional steps

- Lookup: `wiki-librarian locate`, backed by `_manifest.json` at the wiki root.
  Its `notes` carry `title`/`tags`/`category`/`ticket`/`package`/`path`,
  `tickets` are keyed by ID, `packages` by name, and `index_files` list
  `title`/`covers`.
- After write: `python3 _scripts/gen-manifest.py`, run from the wiki root, to
  update `_manifest.json` with new or modified files.
