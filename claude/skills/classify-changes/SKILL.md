---
name: classify-changes
description: Classify changed files in a local git diff into buckets (source, state, binary, IDE artifact, submodule) for downstream review skills. Reads project CLAUDE.md `## Review Noise` for project-specific patterns on top of a generic baseline. Use as a primitive when a consumer skill needs to know which files to deep-review vs. acknowledge vs. flag as suspicious.
---

# classify-changes

Classify the files in a local diff into review-relevant buckets. Designed as a primitive for skills that need to filter noise before deep review (`diff-review`, future `test-quality`, `write-and-review` loop, etc.).

## Arguments (`$ARGUMENTS`)

| Arg | Meaning |
|---|---|
| `<git-ref>` or `<range>` | Classify changes in that ref/range (e.g. `HEAD~3..HEAD`, `main..feature/x`). |
| (no arg) | Classify staged + unstaged working-tree changes. |
| `--format=yaml` | Emit YAML (default — machine-parseable for skill consumers). |
| `--format=human` | Emit a human-readable summary (for manual invocation). |

## Categories

- **`source`** — Source code AND non-code text files that should be deep-read for review (markdown, RST, plain text, YAML/JSON config likely to contain logic, hand-written SVGs, etc.). When in doubt, default here so review isn't skipped.
- **`state`** — Generated, lock, or project-state files. Acknowledge presence but don't deep-review.
- **`binary`** — Binary content (images, archives, compiled artifacts). Acknowledge presence; content isn't reviewable as text.
- **`ide_artifact`** — Editor autosaves, swap files, OS metadata. Should not normally be in a diff — consumers typically flag as ⚠️ (likely accidental commit).
- **`submodule`** — Submodule pointer change. Reviewing the actual change requires descending into the submodule.

## Process

1. **Resolve diff scope.**
   - Range: `git diff --name-only <range>` for the file list. For mode detection, use `git diff --raw <range>` — output is one line per file:
     ```
     :100644 100644 abc123 def456 M  path/to/file
     :160000 160000 abc123 def456 M  path/to/submodule
     ```
     The fields are `:<src-mode> <dst-mode> <src-sha> <dst-sha> <status>\t<path>`. The second mode (`<dst-mode>`) is the post-change mode; `160000` indicates a submodule pointer.
   - No arg: same commands but with `HEAD` instead of `<range>` (e.g., `git diff --name-only HEAD`, `git diff --raw HEAD`). Covers staged + unstaged combined.
2. **Walk up to find the closest project `CLAUDE.md`.** If it has a `## Review Noise` section, parse the per-category patterns. If absent, use only the generic baseline.
3. **Classify each file.** First match wins, in this order:
   - Submodule pointer (mode `160000` / git type `commit`) → `submodule`
   - Project CLAUDE.md `## Review Noise` patterns (most specific first)
   - Generic baseline patterns (below)
   - Otherwise → `source`
4. **Emit the result** in the requested format.

## Reading project CLAUDE.md `## Review Noise`

Expected shape:

```markdown
## Review Noise

### State
- `**/*.asset`
- `**/ProjectSettings/*`

### Binary
- `**/*.fbx`

### IDE artifacts
- (additional patterns specific to the project's tooling)
```

Subheadings map directly to the categories above. Patterns use gitignore semantics:
- `**/` matches any directory depth (e.g. `**/*.asset` matches both `Foo/Bar/baz.asset` and `qux.asset`)
- `*` matches any chars except `/`
- Leading `/` anchors to repo root; otherwise patterns match anywhere in the tree
- Trailing `/` would match a directory (rare in this context)

Reference implementation: Python's `pathspec` library (`PathSpec.from_lines('gitwildmatch', [pattern]).match_file(path)`). If `pathspec` isn't available, write a simple matcher: split the path by `/`, walk through pattern segments, treat `**` as a multi-segment wildcard. Avoid `fnmatch` alone — it doesn't implement gitignore's `**` correctly.

## Generic baseline patterns

### State
- Lock files: `package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `bun.lockb`, `Cargo.lock`, `Pipfile.lock`, `poetry.lock`, `Gemfile.lock`, `composer.lock`, `go.sum`
- Generated trees that occasionally show up in diffs: `node_modules/**`, `dist/**`, `build/**`, `target/**`, `out/**`, `.next/**`, `.nuxt/**`

### Binary
- Images: `*.png`, `*.jpg`, `*.jpeg`, `*.gif`, `*.webp`, `*.bmp`, `*.tiff`, `*.ico`, `*.svg` (sometimes — large generated SVGs are not reviewable as text; small hand-written ones are)
- Audio/video: `*.mp3`, `*.wav`, `*.ogg`, `*.flac`, `*.mp4`, `*.mov`, `*.webm`, `*.avi`, `*.mkv`
- 3D / fonts: `*.fbx`, `*.obj`, `*.glb`, `*.gltf`, `*.ttf`, `*.otf`, `*.woff`, `*.woff2`, `*.eot`
- Archives: `*.zip`, `*.tar`, `*.tar.gz`, `*.tgz`, `*.7z`, `*.rar`, `*.bz2`
- Compiled: `*.exe`, `*.dll`, `*.so`, `*.dylib`, `*.a`, `*.o`, `*.class`, `*.pyc`, `*.bin`
- Documents: `*.pdf` (not reviewable as text in a diff)

### IDE artifacts
- Emacs: `#*#` (autosave), `*~` (backup)
- Vim: `*.swp`, `*.swo`, `*.swn`
- OS: `.DS_Store`, `Thumbs.db`, `desktop.ini`
- JetBrains workspace state: `.idea/workspace.xml`, `.idea/tasks.xml`

## Output formats

### YAML (default, for programmatic consumers)

```yaml
---
scope: <range or "working-tree">
total_files: <count>
source:
  - <path>
state:
  - <path>
binary: []
ide_artifact: []
submodule:
  - <path>
---
```

All five category keys are always emitted (empty arrays included). Consumers can rely on the schema being stable.

### Human (for manual invocation)

```
## classify-changes — <scope>

Source (N): <list>
State (N, not deep-reviewed): <list>
Binary (N, not reviewable): <list>
IDE artifacts (N — likely accidental): <list>
Submodule pointers (N — review separately): <list>

Total: N files
```

## Composition notes

Designed for consumer skills like `diff-review`:
- Deep-read only files in `source`
- Acknowledge `state` and `binary` in summaries without reading
- Surface `ide_artifact` as ⚠️ findings ("likely accidental commit")
- For each `submodule` entry, recommend descending into the submodule for proper review

The YAML output schema is the contract — keep it stable across versions; downstream skills depend on the keys being present.
