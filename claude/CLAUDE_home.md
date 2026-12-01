# User Preferences

## Shell Tools

- Prefer `rg` (ripgrep) over `grep` for all shell search operations. Do not use `grep` in Bash tool calls.
- Prefer `fd` over `find` for file searching in Bash tool calls.
- Prefer `sd` over `sed` for text substitution in Bash tool calls.
- Prefer `jq` for JSON parsing and manipulation in Bash tool calls.
- Prefer `yq` for YAML parsing and manipulation in Bash tool calls.
- Prefer `tree` (with depth limits) over `ls -R` for directory structure overview in Bash tool calls.
- Prefer `tokei` for codebase language/line count summaries in Bash tool calls.

## File Formats

- All local documents (research plans, notes, design docs) and shared documents (READMEs, CI docs) should be written in Markdown.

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

## Diff Stack Workflow

Work in small, atomic diffs. Each diff is self-contained, testable, and requires
explicit user sign-off before proceeding to the next.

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

## Writing Style

Write prose the way the `humanizer:humanizer` skill does. These rules apply to
everything you write for me: chat replies, documents, commit messages, PR
descriptions, code comments.

Keep every sentence that adds something I did not already have. Cut the rest.

### Always on

These five survive most rewrites, so watch for them as you draft rather than
afterwards:

- **No "not X but Y."** Also `not just/only/merely X, but Y`, `it's not X, it's
  Y`, and the same contrast split across two sentences. The negative half names
  something nobody claimed. State the point directly. Keep the contrast only
  when the negative half corrects a belief I actually hold.
- **No one-line closers.** A one-sentence paragraph restating the one above it,
  `That is the real win.`, `That distinction matters.`, or a line after an
  example naming what the example showed. Keep a short closing sentence only
  when it carries a new fact or consequence.
- **No forced triads.** Three parallel items because three sounds complete.
  Use the number of items the meaning calls for.
- **Dashes only where a dash is right.** Not as the universal connector. Commas,
  colons, and full stops usually fit better.
- **Bold is not decoration.** Do not bold every list item's first few words as a
  label. Bold a phrase when it genuinely needs weight.

Also avoid: stock AI words (`delve`, `leverage`, `robust`, `seamless`,
`testament to`, `landscape`), sales language, inflated significance, and
chatbot residue (`Certainly!`, `I hope this helps`, `Great question`).

Do not re-explain context I already have. Put the answer or decision first.

### Invoke the skill

Run `humanizer:humanizer` explicitly when editing or reviewing prose as the
task: documents, READMEs, a long write-up, or when I ask you to clean up text.
The full skill has 26 patterns; the list above is only the subset worth keeping
in working memory.

In file mode it changes prose only. Code blocks, inline code, commands, paths,
YAML metadata, and link targets stay untouched.
