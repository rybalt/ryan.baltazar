---
name: stack-map
description: Update the "Stack Map" section in all PRs of a stacked-diff branch series. Creates missing PRs (as drafts) for branches that don't have them yet. Discovers the stack by walking PR base/head refs on the remote (primary), or the local git graph via branch name prefix + lineage checks (fallback for the pre-PR local workflow).
---

# Stack Map

Update the stack map across all PRs in the current diff stack.

## Helpers

- `insert_stack_map.py` (alongside this file) — splices a `## Stack Map`
  section into a PR body. Reads the body from stdin or `--in`; writes to
  stdout or `--out`. Idempotent: replaces an existing section if present,
  otherwise inserts after `# Purpose of this PR`. Preserves CRLF line
  endings.

  Usage:

  ```bash
  python3 ~/.claude/skills/stack-map/insert_stack_map.py \
    --urls URL1 URL2 URL3 \
    --current URL2 \
    --in body.md --out new-body.md
  ```

## Phase 1: Identify the stack

There are two discovery modes. Pick one before collecting branches:

- **PR-chain mode (primary)** — walk PR base/head refs on the remote. Use
  this when invoked with a PR number/URL, when the stack's branches aren't
  all local, when branch names don't follow the `prefix/NNN-leaf`
  convention, or when the current branch isn't a member of a prefix stack.
  The stack map describes PR base relationships, so `baseRefName` is the
  authoritative source and this mode does not depend on local checkout or
  naming.
- **Git-prefix mode (fallback)** — walk the local git graph by branch-name
  prefix + ancestry. Use this for the pre-PR local workflow: branches exist
  locally, share a `prefix/NNN-leaf` naming scheme, and PRs may not exist
  yet.

**Selection:** if the invocation supplies a PR arg → PR-chain mode. Else,
inspect the current branch: if it matches a `prefix/NNN-leaf` pattern AND
that prefix has sibling branches locally → git-prefix mode; otherwise →
PR-chain mode (seed from the current branch's open PR, if any). If neither a
PR arg nor a usable current-branch PR is available, abort with a clear error.

### 1-A: PR-chain mode (primary)

Determine the GH host and `owner/repo` from `git remote get-url origin`.

**Seed.** Start from the given PR (number/URL), or the open PR whose
`headRefName` == the current branch:

```bash
GH_HOST=<host> gh pr view <seed> --repo <owner/repo> \
  --json number,url,state,title,headRefName,baseRefName
```

Walk both directions from the seed using `gh pr list`'s branch filters —
each hop is a single direct query, no naming convention or local checkout
required:

**Walk down (toward base).** From the current base branch, find the PR whose
head *is* that branch:

```bash
GH_HOST=<host> gh pr list --repo <owner/repo> --state all --limit 5 \
  --head <current-base-branch> \
  --json number,url,state,title,headRefName,baseRefName
```

Repeat with each result's `baseRefName`. Stop when the base is `main`, or
when no PR has that branch as its head — that branch is the stack's base,
not a member.

**Walk up (toward leaf).** This is the "is base of `<PR>`" lookup — find the
PR(s) that base *on* the current head branch:

```bash
GH_HOST=<host> gh pr list --repo <owner/repo> --state all --limit 5 \
  --base <current-head-branch> \
  --json number,url,state,title,headRefName,baseRefName
```

Repeat with each result's `headRefName`. Stop when nothing bases on the
current head. A merged downstream PR whose base branch was deleted also
stops the walk — that's expected; recover it from existing stack maps in
Phase 1d.

Seeding mid-stack is fully supported: the down-walk and up-walk together
reconstruct the whole chain from any member.

(For a small repo you can instead bulk-fetch once with `gh pr list --state
all --limit 100` and resolve the chain client-side; the filtered queries
above avoid guessing a `--search` token.)

The resulting chain is already linearly ordered by base pointers — no numeric
sort or stale-branch detection needed. If an up-walk query returns more than
one PR for a single base branch (fork in the chain), stop and surface the
ambiguity to the user rather than guessing which branch to follow.

### 1-B: Git-prefix mode (fallback)

#### Extract the branch prefix

From the current branch name, extract the prefix — everything up to and
including the last `/` before the numeric/leaf segment.

Example: `rybalt/hand-extensibility/040-create-hand-tracker-flow`
yields prefix `rybalt/hand-extensibility/`.

#### Collect candidate branches

List all local branches matching the prefix:

```bash
git branch --list '<prefix>*' --format='%(refname:short)'
```

#### Build the linear stack

Sort candidates into a linear ancestor chain:

1. For each candidate branch, check if its tip is an ancestor of the current
   branch OR if the current branch tip is an ancestor of the candidate
   (`git merge-base --is-ancestor`).
2. Also check each candidate against every other candidate — the stack must
   form a linear chain where each branch is a strict ancestor of the next.
3. **Stale branch detection:** A branch is stale if its tip is reachable from
   (i.e., an ancestor of) a branch that appears *earlier* in the numeric
   sort order. This indicates it was merged laterally (e.g., `031` merged
   into `030`) rather than being a forward step in the stack. Exclude stale
   branches.
4. Sort the remaining branches in topological order (ancestors first).

### 1c: Include `main` as the implicit base

The bottom of the stack targets `main`. Do not include `main` itself in the
stack map — it is the base, not a stack member.

### 1d: Surface any existing stack maps

While the PRs are already in hand (PR-chain mode) or once located (Phase 2a
in git-prefix mode), read each PR body for a prior `## Stack Map` section and
note every PR URL it lists. These carry historical/merged PRs no longer in
the branch chain and MUST be preserved in Phase 3a. Doing this during
discovery ensures the presented stack reflects the true canonical set.

### 1e: Present the discovered stack

Before proceeding, show the user the discovered stack and ask for
confirmation. Include the discovery mode used and any historical PRs picked
up from existing stack maps:

```
Discovered stack (ancestor → leaf) — PR-chain mode:
  1. #516 ci-updates-convert-build-yml            → main
  2. #558 ci-updates-convert-package-validate-yml → #516
  3. #559 ci-updates-convert-player-tests         → #558
  4. #560 ci-updates-convert-tests-yml            → #559  ← seed

Historical (from existing stack maps): none

Proceed?
```

Wait for user confirmation before continuing.

## Phase 2: Find or create PRs

### 2a: Find existing PRs

PR-chain mode already resolved every stack member to a PR in Phase 1-A —
skip straight to 2b for any branch still lacking one (rare in this mode).

In git-prefix mode, search for a PR per branch:

```bash
GH_HOST=<host> gh pr list --head <branch> --state all --json number,url,state,title --limit 5
```

Use the remote URL to determine the GH host and `owner/repo`. If a branch
has multiple PRs, prefer the open one. If all are closed/merged, use the
most recent.

### 2b: Create missing PRs

For each branch that has NO PR (open, draft, or merged):

1. Push the branch to origin if not already pushed:
   ```bash
   git push -u origin <branch>
   ```
2. Determine the base branch: the previous branch in the stack, or `main`
   for the first branch.
3. Read the PR template from `.github/pull_request_template.md` in the repo.
4. Create a draft PR using `gh pr create`:
   - **Title:** auto-generate from the branch name. Strip any leading
     prefix and numeric segment, convert hyphens to spaces, title-case.
     Example: `040-create-hand-tracker-flow` → `Create hand tracker flow`;
     `ci-updates-convert-tests-yml` → `Convert tests yml`.
   - **Body:** use the repo PR template. Insert the `## Stack Map` section
     (populated in Phase 3) after the `# Purpose of this PR` heading and
     its content (before `# Notes to Reviewers`). Leave template sections
     as-is for the user to fill in later.
   - **Draft:** always create as draft (`--draft`).

**Important:** Ask the user before creating any new PRs. Show them which
branches need PRs, the auto-generated titles, and the base branches. Let
them adjust titles or skip branches before proceeding.

## Phase 3: Build and update the stack map

### 3a: Collect the canonical PR list

The stack map is the **union** of:

1. **Existing entries** — PR URLs already present in any `## Stack Map`
   section across PRs in the stack. These represent historical PRs (e.g.,
   merged PRs whose branches were squash-merged and are no longer in the
   git lineage). Use the URLs already gathered in Phase 1d (every discovered
   PR body scanned for a `## Stack Map` section).
2. **Newly discovered PRs** — PRs found or created in Phase 2 that are not
   already in the existing entries.

Merge these two lists, **preserving the order of existing entries** and
appending new PRs at the end in stack order (ancestors first). Deduplicate
by PR number.

### 3b: Format the stack map content

Each line is a bullet with a bare PR URL. The stack map is **per-PR** — the
PR whose body is being updated gets a right-arrow emoji (`➡️`) prepended
before its URL:

```markdown
## Stack Map
* https://github.cds.internal.unity3d.com/unity/com.unity.xr.hands/pull/458
* https://github.cds.internal.unity3d.com/unity/com.unity.xr.hands/pull/464
* ➡️ https://github.cds.internal.unity3d.com/unity/com.unity.xr.hands/pull/470
* https://github.cds.internal.unity3d.com/unity/com.unity.xr.hands/pull/477
```

- Use the full URL, not shorthand — GitHub renders these as rich PR links
  with status icons.
- Include all PRs regardless of state (open, merged, closed).
- Never remove a PR URL that was already in a stack map — merged PRs are
  part of the feature's development history.
- The `➡️` indicator must point to the correct PR in **each** PR's body.
  Generate a separate stack map string per PR being updated.

### 3c: Update each PR body

For each PR in the stack (only PRs that are OPEN or DRAFT — skip merged/closed):

1. Fetch the current body to a file:
   ```bash
   GH_HOST=<host> gh pr view <number> --json body -q '.body' > /tmp/pr-<number>-orig.md
   ```
2. Splice the Stack Map in using the helper (see `## Helpers` above):
   ```bash
   python3 ~/.claude/skills/stack-map/insert_stack_map.py \
     --urls <url1> <url2> ... <urlN> \
     --current <url-for-this-PR> \
     --in /tmp/pr-<number>-orig.md \
     --out /tmp/pr-<number>-new.md
   ```
   The helper handles both insert and replace cases idempotently.
3. Update the PR using `--body-file` to avoid shell-escaping issues:
   ```bash
   GH_HOST=<host> gh pr edit <number> --body-file /tmp/pr-<number>-new.md
   ```

### 3d: Report results

After updating, report what was done:

```
Stack map updated across N PRs:
  #458 — [XR-8785] [1/N] Add xr.sdk.openxr submodule... (merged, updated)
  #470 — [XR-9443] [5/N] Create hand extensibility... (open, updated)
  #477 — [XR-9735] Create hand tracker flow (open, created + updated)
```

## Notes

- The skill determines the GH host from `git remote get-url origin`. For
  `github.cds.internal.unity3d.com`, set `GH_HOST` accordingly.
- Never force-push or modify branch content — this skill only touches PR
  metadata (body text).
- If a branch has been deleted from the remote but has a merged PR, still
  include that PR in the stack map.
- When the PR body uses `\r\n` line endings (common from GitHub), preserve
  that convention when writing back.
