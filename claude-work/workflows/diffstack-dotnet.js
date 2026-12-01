export const meta = {
  name: 'diffstack-dotnet',
  description: 'Run one run-ahead segment of a stacked-diff plan for a .NET solution (.NET runner variant of diffstack): code, verify (dotnet build -warnaserror + dotnet test), review, and provisionally commit each diff until a leash gate fires. Fix mode runs one review-follow-up pass on diff N from a fix brief and commits it (uncommitted tip) or folds it into its provisional commit.',
  whenToUse: 'Executing an approved stacked-diff plan under the Stack Acceptance Model. args: {plan, repo, project, base?, horizon?, models?, preflightOnly?, fixBrief?, diff?} (absolute paths; project = directory holding the .slnx/.sln, default repo; base defaults to origin/main). Runs diffstack init itself on a branch with no commits beyond base. preflightOnly parses the plan and slices briefs without running the loop. Fix mode iff fixBrief (absolute path to a fix brief .md) is set; diff (N) is then required: codes, verifies (the fix brief\'s **Tests** line if it has one, else diff N\'s), and reviews the fix against both briefs, then commits N if it is the uncommitted tip or folds it into N\'s provisional commit with `git history fixup`; refuses accepted diffs; stops after N.',
  phases: [
    { title: 'Preflight', detail: 'parse plan, check repo state, slice briefs' },
    { title: 'Fix preflight', detail: 'fix mode: resolve diff N, its commit, and the fix brief Tests line' },
    { title: 'Code', detail: 'diff-coder' },
    { title: 'Verify', detail: 'dotnet build -warnaserror + declared dotnet test runs' },
    { title: 'Review', detail: 'package + diff-reviewer' },
    { title: 'Publish', detail: 'provisional commit (fix mode: commit or fold)' },
  ],
}

// Derived from rybalt/claude-work/workflows/diffstack.js; keep the two diffable. Differences:
//   - Tests entries are `dotnet: [<target>] [<filter args>]` for xUnit v3 on Microsoft.Testing.Platform (MTP):
//     target = test project dir/csproj (`--project`), .sln/.slnx (`--solution`), or empty (the solution found in
//     the project dir); filter args ∈ FILTER_OPTIONS. The script parses entries; unparsable or unrecognized entries
//     and declared-but-empty run lists stop at preflight instead of dropping silently.
//   - No Tests line ⇒ `dotnet test` on the solution; no Runtime/ ⇒ PlayMode scope rule.
//   - Live-tagged tests (trait `Category=Live`, hit GHES) are excluded via `--filter-not-trait Category=Live`
//     unless the entry's filter args name Category.
//   - Verify runs on general-purpose: `dotnet build -warnaserror` is the compile gate, then `dotnet test --no-build
//     --ignore-exit-code 8`; pass/fail comes from the MTP summary counts and the exit code (2 = test failures).
//   - A run that executes zero tests fails (fix rounds apply) instead of passing vacuously.
//   - VERIFY carries free-form notes instead of Unity environment-issue kinds; no `.meta` sibling handling.
//   - Fix mode (args.fixBrief + args.diff): one follow-up pass on diff N. Diff N maps to commits by the
//     `[diffstack <planBase> diff <id>]` line publishPrompt writes; artifacts are `fix-<N>-<k>-*`.

// Each schema mirrors an existing text contract; field meanings live there, not here:
//   PLAN    ← CLAUDE_home.md "Sign-off Checklists" + "Test Scope in Plan Files"
//   STATUS  ← diff-coder.md "Output Format"
//   VERIFY  ← verifyPrompt below
//   VERDICT ← diff-review/SKILL.md "Verdict block" + "Finding tags"

const TESTS = {
  type: 'object',
  description: 'Parsed `**Tests** —` line.',
  properties: {
    declared: { type: 'boolean', description: 'False if the diff has no `**Tests**` line.' },
    runs: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          runner: { type: 'string', enum: ['dotnet'] },
          entry: { type: 'string', description: 'Text after `dotnet:`, trimmed, otherwise verbatim (quotes kept).' },
        },
        required: ['runner', 'entry'],
      },
    },
    manual: { type: 'boolean' },
    unrecognized: { type: 'array', items: { type: 'string' }, description: 'Every entry of the Tests line that is neither `manual` nor a `dotnet:` entry, verbatim.' },
  },
  required: ['declared', 'runs', 'manual', 'unrecognized'],
}

const PLAN = {
  type: 'object',
  properties: {
    solution: { type: 'string', description: 'The single .slnx (else the single .sln) in the project directory, as a file name; empty if none or ambiguous.' },
    horizon: { type: 'integer', minimum: 1, description: 'Plan header `Horizon: N`; 3 if absent.' },
    repoState: {
      type: 'object',
      properties: {
        initialized: { type: 'boolean', description: '`diffstack base` exits 0.' },
        branch: { type: 'string' },
        clean: { type: 'boolean', description: '`git status --porcelain` prints nothing.' },
        provisionalCount: { type: 'integer', minimum: 0, description: 'Output of `diffstack count`; 0 if not initialized.' },
        aheadOfBase: { type: 'integer', minimum: 0, description: 'Commits on HEAD not on the base branch.' },
        committedDiffIds: { type: 'array', items: { type: 'string' }, description: 'Ids from `[diffstack <plan> diff <id>]` trailers in the provisional range.' },
      },
      required: ['initialized', 'branch', 'clean', 'provisionalCount', 'aheadOfBase', 'committedDiffIds'],
    },
    diffs: {
      type: 'array',
      description: 'Every `### Diff N` section in plan order, including accepted ones.',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'N from the `### Diff N` heading.' },
          title: { type: 'string' },
          checkpoint: { type: 'boolean', description: 'Heading carries a `checkpoint` tag.' },
          accepted: { type: 'boolean', description: 'Its `User sign-off` box is checked.' },
          briefPath: { type: 'string', description: 'Path printed by gen-task-brief; empty if not generated.' },
          tests: TESTS,
        },
        required: ['id', 'title', 'checkpoint', 'accepted', 'briefPath', 'tests'],
      },
    },
  },
  required: ['solution', 'horizon', 'repoState', 'diffs'],
}

const STATUS = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['DONE', 'DONE_WITH_CONCERNS', 'BLOCKED', 'NEEDS_CONTEXT'] },
    filesChanged: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          path: { type: 'string' },
          change: { type: 'string', enum: ['created', 'modified', 'deleted'] },
          summary: { type: 'string' },
        },
        required: ['path', 'change', 'summary'],
      },
    },
    keyDecisions: { type: 'array', items: { type: 'string' } },
    selfReview: { type: 'array', items: { type: 'string' } },
    concerns: { type: 'array', items: { type: 'string' } },
    observations: { type: 'array', items: { type: 'string' } },
    missing: { type: 'array', items: { type: 'string' } },
    premiseViolations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          assumption: { type: 'string' },
          observed: { type: 'string' },
          evidence: { type: 'string' },
        },
        required: ['assumption', 'observed', 'evidence'],
      },
    },
  },
  required: ['status', 'filesChanged', 'keyDecisions', 'selfReview', 'concerns', 'observations', 'missing', 'premiseViolations'],
}

const VERIFY = {
  type: 'object',
  properties: {
    compile: {
      type: 'object',
      properties: {
        succeeded: { type: 'boolean' },
        errors: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              file: { type: 'string' },
              line: { type: 'integer' },
              message: { type: 'string' },
            },
            required: ['file', 'line', 'message'],
          },
        },
        command: { type: 'string', description: 'The build command as run.' },
      },
      required: ['succeeded', 'errors', 'command'],
    },
    testRuns: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          runner: { type: 'string', enum: ['dotnet'] },
          target: { type: 'string', description: 'Copied from the requested run.' },
          command: { type: 'string', description: 'The test command as run.' },
          exitCode: { type: 'integer', description: 'Exit code of `dotnet test`.' },
          total: { type: 'integer', minimum: 0, description: 'From the `Test run summary:` block; 0 if no block.' },
          succeeded: { type: 'integer', minimum: 0 },
          failed: { type: 'integer', minimum: 0 },
          skipped: { type: 'integer', minimum: 0 },
          nonLiveSelected: { type: 'integer', minimum: -1, description: 'Total from the Live-exclusion probe; -1 if the probe was not requested.' },
          durationSeconds: { type: 'number' },
          failures: {
            type: 'array',
            items: {
              type: 'object',
              properties: { test: { type: 'string' }, message: { type: 'string' } },
              required: ['test', 'message'],
            },
          },
          error: { type: 'string', description: 'First error lines iff exitCode ∉ {0, 2}; empty otherwise.' },
        },
        required: ['runner', 'target', 'command', 'exitCode', 'total', 'succeeded', 'failed', 'skipped', 'nonLiveSelected', 'failures', 'error'],
      },
    },
    notes: { type: 'array', items: { type: 'string' } },
  },
  required: ['compile', 'testRuns', 'notes'],
}

const VERDICT = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['LGTM', 'NEEDS_HUMAN_REVIEW', 'NEEDS_CHANGES', 'REJECT'] },
    blockers: { type: 'integer', minimum: 0 },
    warnings: { type: 'integer', minimum: 0 },
    suggestions: { type: 'integer', minimum: 0 },
    multiModel: { type: 'boolean' },
    reportFile: { type: 'string' },
    findings: {
      type: 'array',
      description: 'Every ❌/⚠️/💡 finding, nits included.',
      items: {
        type: 'object',
        properties: {
          severity: { type: 'string', enum: ['error', 'warning', 'suggestion'] },
          category: { type: 'string' },
          summary: { type: 'string' },
          file: { type: 'string' },
          line: { type: 'integer' },
          fix: { type: 'string' },
          merge: { type: 'string', enum: ['blocking', 'advisory', 'unsure'] },
          kind: { type: 'string', enum: ['mechanical', 'judgment'] },
          cannotVerify: { type: 'boolean', description: 'A "Cannot verify from diff" finding.' },
        },
        required: ['severity', 'category', 'summary', 'file', 'fix', 'merge', 'kind'],
      },
    },
  },
  required: ['verdict', 'blockers', 'warnings', 'suggestions', 'multiModel', 'reportFile', 'findings'],
}

const PACKAGE = {
  type: 'object',
  properties: { diffFile: { type: 'string' } },
  required: ['diffFile'],
}

const INIT = {
  type: 'object',
  properties: { sha: { type: 'string' } },
  required: ['sha'],
}

const PUBLISH = {
  type: 'object',
  properties: {
    sha: { type: 'string', description: 'New HEAD; empty if the commit failed.' },
    staged: { type: 'array', items: { type: 'string' } },
    leftovers: { type: 'array', items: { type: 'string' }, description: 'Other paths in `git status --porcelain`, left unstaged.' },
    error: { type: 'string', description: 'Empty on success.' },
  },
  required: ['sha', 'staged', 'leftovers', 'error'],
}

const FIX = {
  type: 'object',
  properties: {
    pass: { type: 'integer', minimum: 1, description: '1 + the number of existing `fix-<N>-<digits>-brief.md` files.' },
    briefPath: { type: 'string', description: 'Path printed by gen-task-brief; empty if it failed.' },
    acceptedShas: { type: 'array', items: { type: 'string' }, description: 'Commits at or below the accepted ref carrying the diff marker.' },
    provisionalShas: { type: 'array', items: { type: 'string' }, description: 'Commits in accepted..HEAD carrying the diff marker.' },
    dirty: {
      type: 'array',
      items: {
        type: 'object',
        properties: { path: { type: 'string' }, untracked: { type: 'boolean' } },
        required: ['path', 'untracked'],
      },
    },
    fixTests: TESTS,
    error: { type: 'string', description: 'Empty unless a command failed or the fix brief is unreadable.' },
  },
  required: ['pass', 'briefPath', 'acceptedShas', 'provisionalShas', 'dirty', 'fixTests', 'error'],
}

const FOLD = {
  type: 'object',
  properties: {
    sha: { type: 'string', description: 'New HEAD; empty if the fold failed.' },
    diffSha: { type: 'string', description: 'Rewritten commit carrying the diff marker; empty if the fold failed.' },
    staged: { type: 'array', items: { type: 'string' } },
    leftovers: { type: 'array', items: { type: 'string' }, description: 'Other paths in `git status --porcelain`, left unstaged.' },
    error: { type: 'string', description: 'Empty on success.' },
  },
  required: ['sha', 'diffSha', 'staged', 'leftovers', 'error'],
}

// Gate helpers: return a leash-gate record to stop on, or null to continue.

// Simple MTP filters only: they AND across options and OR within one (filter-not-* AND), and the VSTest
// `--filter` / `--filter-query` flavors cannot be combined with them.
const FILTER_OPTIONS = ['--filter-class', '--filter-method', '--filter-trait', '--filter-not-trait', '--filter-namespace']
const LIVE = 'Category=Live'
const ENTRY_GRAMMAR = `\`dotnet: [<target>] [${FILTER_OPTIONS.map(o => `${o} <v>`).join(' | ')}]...\` or \`manual\``

function tokenize(s) {
  const out = []
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g
  let m
  while ((m = re.exec(s))) out.push(m[1] ?? m[2] ?? m[3])
  return out
}

// → {target, filters: [{option, value}]}, or {error} for anything outside the entry grammar.
function parseEntry(entry) {
  const t = tokenize(entry)
  const target = t.length && !t[0].startsWith('-') ? t.shift() : ''
  const filters = []
  while (t.length) {
    const option = t.shift(), value = t.shift()
    if (!FILTER_OPTIONS.includes(option) || value === undefined || value.startsWith('-'))
      return { error: `unrecognized **Tests** entry \`dotnet: ${entry}\`; expected ${ENTRY_GRAMMAR}` }
    filters.push({ option, value })
  }
  return { target, filters }
}

function testRunsFor(d) {
  if (d.tests.declared) return d.tests.runs.map(r => parseEntry(r.entry))
  log(`Diff ${d.id}: no **Tests** line; defaulting to \`dotnet test\` on the solution, Live excluded`)
  return [{ target: '', filters: [] }]
}

const shq = s => `'${s.replace(/'/g, `'\\''`)}'`

// Live tests hit GHES, so they run only when the entry's filter args take a position on Category.
function effectiveFilters(r) {
  if (r.filters.some(f => /\bCategory\b/.test(f.value))) return r.filters
  return [...r.filters, { option: '--filter-not-trait', value: LIVE }]
}

const targetsLive = r => r.filters.some(f => f.option === '--filter-trait' && f.value === LIVE)

// The same selection with the Live trait inverted: counts non-Live tests a Live-targeted entry's other filters pick.
const probeFilters = r => [...r.filters.filter(f => !(f.option === '--filter-trait' && f.value === LIVE)), { option: '--filter-not-trait', value: LIVE }]

// A solution run exits 8 if any one project matches zero tests, so exit 8 is ignored and the summary counts decide.
function testCommand(r, solution, filters = effectiveFilters(r)) {
  const target = /\.slnx?$/.test(r.target) ? ['--solution', shq(r.target)]
    : r.target ? ['--project', shq(r.target)]
    : ['--solution', shq(solution)]
  return ['dotnet test --no-build', ...target, ...filters.flatMap(f => [f.option, shq(f.value)]), '--ignore-exit-code 8'].join(' ')
}

// An unparsed Tests entry would otherwise vanish and leave the diff verified by nothing.
function planErrors(diffs, solution) {
  return diffs.flatMap(d => {
    const runs = testRunsFor(d)
    return [
      ...d.tests.unrecognized.map(e => `Diff ${d.id}: unrecognized **Tests** entry \`${e}\`; expected ${ENTRY_GRAMMAR}`),
      ...runs.filter(r => r.error).map(r => `Diff ${d.id}: ${r.error}`),
      ...(!solution && runs.some(r => !r.error && !r.target) ? [`Diff ${d.id}: a run targets the solution, but the project directory holds no single .slnx/.sln`] : []),
      ...(d.tests.declared && !d.tests.runs.length && !d.tests.manual && !d.tests.unrecognized.length
        ? [`Diff ${d.id}: **Tests** line declares no runs`] : []),
    ]
  })
}

function checkpointGate(d) {
  if (d.checkpoint || d.tests.manual) return { gate: 'checkpoint', detail: d.tests.manual ? 'manual test steps' : 'checkpoint tag' }
  return null
}

function coderGate(s) {
  if (s.premiseViolations.length) return { gate: 'premise', detail: s.premiseViolations }
  if (s.status !== 'DONE') return { gate: 'escalation', detail: { status: s.status, concerns: s.concerns, missing: s.missing } }
  return null
}

// A verify agent that skipped declared runs is broken, not the diff, so stop rather than retry diff-coder.
// Build errors skip the test runs, so only check once the build succeeds.
function verifyGate(d, v) {
  if (!v.compile.succeeded) return null
  const declared = testRunsFor(d).length
  if (v.testRuns.length < declared)
    return { gate: 'verify', detail: { declared, reported: v.testRuns.length, notes: v.notes } }
  return null
}

// A run that executed nothing counts as a failure so diff-coder gets fix rounds (a missing test is fixable);
// a wrong plan filter still stops once MAX_FIX_ROUNDS is spent. All-skipped passes only for a Live-targeted
// entry whose selection holds no non-Live test (Live tests skip themselves without GHES credentials).
// Exit 2 = test failures; any other nonzero exit is a command error (bad option, missing build output).
function verifyFailures(d, v) {
  if (!v.compile.succeeded) return [`build: ${v.compile.command}`, ...v.compile.errors.map(e => `${e.file}:${e.line} — ${e.message}`)]
  const label = r => `[${r.command}]`
  const requested = testRunsFor(d)
  return v.testRuns.flatMap((r, i) => {
    if (r.exitCode !== 0 && r.exitCode !== 2) return [`${label(r)} exited ${r.exitCode}: ${r.error}`]
    const req = requested[i]
    const vacuous = r.succeeded + r.failed === 0
      && !(req && targetsLive(req) && r.total > 0 && r.skipped === r.total && r.nonLiveSelected === 0)
    return [
      ...(vacuous ? [`${label(r)} executed no tests (total ${r.total}, skipped ${r.skipped})`] : []),
      ...(r.exitCode === 2 && !r.failures.length ? [`${label(r)} exited 2 (failed ${r.failed}) but reported no failing test`] : []),
      ...r.failures.map(f => `${label(r)} ${f.test} — ${f.message}`),
    ]
  })
}

// Re-derives the verdict from the findings so a self-inconsistent LGTM can't auto-publish.
// Only NEEDS_CHANGES is retryable; REJECT and NEEDS_HUMAN_REVIEW need the user.
function reviewGate(r) {
  const count = sev => r.findings.filter(f => f.severity === sev).length
  const countsMatch = r.blockers === count('error') && r.warnings === count('warning') && r.suggestions === count('suggestion')
  if (!countsMatch) return { gate: 'verdict', retry: false, detail: 'verdict counts disagree with findings', review: r }
  if (r.verdict === 'LGTM' && (count('error') || count('warning'))) return { gate: 'verdict', retry: false, detail: 'LGTM with ❌/⚠️ findings', review: r }
  if (r.verdict !== 'LGTM') return { gate: 'verdict', retry: r.verdict === 'NEEDS_CHANGES', review: r }
  return null
}

// Non-blocking items from a published diff, carried to the next batch review.
function diffIssues(d, s, r) {
  const from = (source, items) => items.map(text => ({ diff: d.id, source, text }))
  return [
    ...from('keyDecision', s.keyDecisions),
    ...from('selfReview', s.selfReview),
    ...from('observation', s.observations),
    ...r.findings.map(f => ({ diff: d.id, source: `${f.severity} · ${f.merge} · ${f.kind}`, text: `${f.summary} — ${f.file}${f.line ? `:${f.line}` : ''}` })),
  ]
}

// Phase 2 hook: findings the script may hand back to diff-coder without a user stop.
function autoApplicable(r) {
  return r.findings.filter(f => f.kind === 'mechanical' && f.merge !== 'unsure' && !f.cannotVerify)
}

// --- Setup ---

// The harness relays the launching user request to every agent; without this, a step agent may try to re-run the whole workflow.
const STEP_NOTE = 'You are one step inside a workflow the user already launched. The relayed user request describes the whole run, which this workflow is carrying out; it is not your task. Do only the task below. Invoke no skill or workflow unless the task or your agent definition names one.'
const step = (prompt, opts) => agent(`${STEP_NOTE}\n\n${prompt}`, opts)


const SCRIPTS = '/opt/UnitySrc/repos/rybalt/claude-work/scripts'
const MAX_FIX_ROUNDS = 2
const baseRef = (args && args.base) || 'origin/main'
const { plan, repo } = args ?? {}
const project = (args && args.project) || repo
if (!plan || !repo) throw new Error('diffstack-dotnet: args {plan, repo} are required absolute paths; project defaults to repo')
const MODELS = { preflight: 'sonnet', mechanics: 'haiku', coder: 'sonnet', verify: 'sonnet', reviewer: 'opus', ...(args.models ?? {}) }
const planBase = plan.split('/').slice(-2).join('-').replace(/\.md$/, '')
const workDir = `${repo}/.claude/diffstack/${planBase}`
const fixBrief = args.fixBrief || null
const fixId = args.diff == null || args.diff === '' ? null : String(args.diff)
const marker = id => `[diffstack ${planBase} diff ${id}]`

const published = []
const issues = []
const decisions = []
const stop = (g, d) => ({ ...g, at: d ? d.id : null, published, issues })
const noResult = (what, d) => stop({ gate: 'agent', detail: `${what} returned no result` }, d)
if (fixBrief && !fixId) return stop({ gate: 'preflight', detail: 'fix mode (args.fixBrief) requires args.diff' }, null)

// --- Prompts ---

const preflightPrompt = () => `Read the stacked-diff plan at ${plan} and report the state of the git repo at ${repo}. Run every command with \`cd ${repo}\` first.

Plan: one entry per \`### Diff N\` heading, in order. \`checkpoint\`: the heading carries a \`checkpoint\` tag. \`accepted\`: the diff's \`- [x] User sign-off\` box is checked. \`tests\`: the diff's \`**Tests** —\` line, parsed per "Test Scope in Plan Files" in your CLAUDE.md, except that run entries take the form \`dotnet: …\`. Split the line on \`·\` and strip each entry's surrounding backticks. Each entry starting with \`dotnet:\` becomes \`{runner: 'dotnet', entry}\`, where entry is the text after \`dotnet:\`, trimmed, otherwise verbatim (keep quotes; do not interpret it). \`manual\` sets manual. Every other entry goes verbatim into \`unrecognized\`; never drop or reinterpret one. \`declared\` is true iff the diff has a \`**Tests**\` line. \`horizon\`: the plan header's \`Horizon: N\`, else 3. \`solution\`: list \`${project}\` (not recursive); the file name of the single \`*.slnx\`, else of the single \`*.sln\`, else "".

Repo state:
- initialized: \`${SCRIPTS}/diffstack base\` exits 0.
- branch: \`git rev-parse --abbrev-ref HEAD\`.
- clean: \`git status --porcelain\` prints nothing.
- provisionalCount: \`${SCRIPTS}/diffstack count\`; 0 if not initialized.
- aheadOfBase: \`git rev-list --count ${baseRef}..HEAD\`.
- committedDiffIds: the <id> of every \`[diffstack ${planBase} diff <id>]\` line in \`git log --format=%B "$(${SCRIPTS}/diffstack base)..HEAD"\`; empty if not initialized.

For each diff that is neither accepted nor in committedDiffIds, run \`${SCRIPTS}/gen-task-brief ${plan} <id> ${workDir}/diff-<id>-brief.md\` and set briefPath to the path it prints. Otherwise briefPath is "".

Change nothing except the brief files gen-task-brief writes.`

const coderPrompt = (d, feedback) => {
  const interfaces = decisions.length
    ? decisions.map(x => `- Diff ${x.id}: ${x.text}`).join('\n')
    : 'None beyond what earlier commits on the branch show.'
  const base = `1. Where this diff fits: Diff ${d.id} (${d.title}) of plan ${planBase}. Earlier diffs are committed on branch HEAD of ${repo}; work in that repo.
2. Brief file: ${d.briefPath}. Read it first; it is your requirements. It is a slice of the plan ${plan}: when it refers to plan-level sections outside the slice (Contracts, Decisions, Layout, Open decisions), read them there. They are authoritative requirements, not missing context.
3. Interfaces from earlier diffs:
${interfaces}
4. Ambiguity resolution: nothing pre-resolved. Return NEEDS_CONTEXT rather than guess.`
  return withFeedback(base, feedback)
}

const withFeedback = (base, feedback) => !feedback ? base : `${base}

The working tree holds your previous attempt at this diff. Fix these ${feedback.source} findings in place; do not start over:
${feedback.items.map(x => `- ${x}`).join('\n')}`

// fx: {pass, sha} — sha is diff N's provisional commit, or null when N is the uncommitted tip.
const fixCoderPrompt = (d, fx, feedback) => {
  const where = fx.sha
    ? `Diff ${d.id} is committed provisionally as ${fx.sha}; later diffs may sit above it at HEAD. Make the fixes in the working tree of ${repo}; the workflow folds exactly the files you report into ${fx.sha}. Touch only what the fix brief requires.`
    : `Diff ${d.id} is the uncommitted tip: the working tree of ${repo} holds its implementation. Apply the fixes on top of it; do not start over.`
  const base = `1. Where this fits: a review follow-up pass on Diff ${d.id} (${d.title}) of plan ${planBase}. ${where}
2. Fix brief: ${fixBrief}. Read it first; it is your requirements for this pass. Diff ${d.id}'s original brief, ${d.briefPath}, is the spec the fixed diff must still meet. Both are grounded in the plan ${plan}: when they refer to plan-level sections (Contracts, Decisions, Layout, Open decisions), read them there. They are authoritative requirements, not missing context.
3. Interfaces from earlier diffs: none beyond what the commits on the branch show.
4. Ambiguity resolution: nothing pre-resolved. Return NEEDS_CONTEXT rather than guess.
In filesChanged, report every file you changed in this pass, and only those.`
  return withFeedback(base, feedback)
}

const verifyPrompt = (d, solution) => {
  const runs = testRunsFor(d).map((r, i) => {
    const probe = targetsLive(r) ? `\n   Live-targeted; probe command: \`${testCommand(r, solution, probeFilters(r))}\`` : ''
    return `${i + 1}. target: ${r.target || '(solution)'}\n   \`${testCommand(r, solution)}\`${probe}`
  })
  return `Verify the .NET solution at ${project}, inside the git repo ${repo}. Run every command with \`cd ${project}\` first, exactly as written; the single quotes keep filter values away from the shell. Tests use xUnit v3 on Microsoft.Testing.Platform: never add a positional target, \`--logger\`, \`--filter\`, or \`-warnaserror\` to \`dotnet test\`.

1. Build (the compile gate): \`dotnet build -warnaserror --nologo\`. compile.succeeded iff it exits 0. Record each \`error\` diagnostic (\`path(line,col): error CODE: message\`) in compile.errors, deduplicated; line 0 if MSBuild prints none. Set compile.command to the command as run.
2. If the build succeeded, run these test runs in order, one testRuns entry each, with runner 'dotnet', target copied verbatim ('' for the solution), command set to the command as run, and exitCode set to its exit code:
${runs.join('\n')}
   Counts come from the one aggregate block that starts at the line \`Test run summary: …\` (\`Passed!\`, \`Failed!\`, or \`Zero tests ran\`) and holds indented lines \`total: N\`, \`failed: N\`, \`succeeded: N\`, \`skipped: N\` (and sometimes \`error: N\`). It already sums all test projects; do not add the per-module lines above it. Copy total/failed/succeeded/skipped from it; all 0 if the block is missing.
   failures: each \`failed <fully qualified test name> (Nms)\` line, with the first assertion/error line below it as message.
   error: iff exitCode ∉ {0, 2}, the first lines of the error output (for example \`Unknown option\`); otherwise "".
   nonLiveSelected: -1, except for a Live-targeted run where succeeded + failed is 0 and skipped equals total > 0. For that run, also run its probe command and set nonLiveSelected to the probe's total.
3. Put anything else worth knowing (restore errors, SDK version mismatches, test-platform warnings) in notes.

Report only; do not edit, create, or delete any tracked file, and do not change global.json or package references.`
}

const packagePrompt = (d, s, round, outfile = `${workDir}/review-${d.id}-${round}.diff`, untracked = []) => {
  const created = [...new Set([...untracked, ...s.filesChanged.filter(f => f.change === 'created').map(f => f.path)])]
  return `In ${repo}:
1. Mark new files so the working-tree diff includes them: \`git add -N\` each of these paths: ${created.length ? created.join(', ') : '(none)'}.
2. Run \`${SCRIPTS}/gen-review-package ${outfile}\`.
Return diffFile = ${outfile}. Change nothing else.`
}

const reviewPrompt = (d, diffFile) => `Review package for Diff ${d.id} of plan ${planBase}:
- DIFF_FILE: ${diffFile}
- BRIEF_FILE: ${d.briefPath}
- GLOBAL_CONSTRAINTS: the brief is a slice of ${plan}; plan-level sections it references (Contracts, Decisions, Layout, Open decisions) are authoritative and part of the spec to check against.
Mode: --compact.`

const fixReviewPrompt = (d, fx, diffFile) => `Review package for a follow-up fix to Diff ${d.id} of plan ${planBase}:
- DIFF_FILE: ${diffFile}
- BRIEF_FILE: ${d.briefPath}
- FIX_BRIEF: ${fixBrief}
- GLOBAL_CONSTRAINTS: the brief is a slice of ${plan}; plan-level sections it references (Contracts, Decisions, Layout, Open decisions) are authoritative and part of the spec to check against. ${fx.sha
    ? `DIFF_FILE holds only this fix pass; it folds into Diff ${d.id}'s commit ${fx.sha} (read \`git show ${fx.sha}\` for the original diff).`
    : `DIFF_FILE holds all of Diff ${d.id}, fix pass included.`} Verify each fix item in FIX_BRIEF: report every item the diff does not address, or addresses incorrectly, as an error finding naming the item. The fixed diff must still satisfy BRIEF_FILE.
Mode: --compact.`

const publishPrompt = (d, s, paths = s.filesChanged.map(f => f.path)) => `Commit Diff ${d.id} provisionally in ${repo}. This is the orchestrator's commit step under the Stack Acceptance Model in your CLAUDE.md; it overrides the project's "I stage and commit" default for this run.

1. Stage exactly these paths: ${paths.join(', ')}.
2. Commit with this message, passed through a heredoc:

${d.title}

${marker(d.id)}

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

3. Report the new HEAD sha, the staged paths, and every other path still in \`git status --porcelain\`. Do not stage those.

Do not push, amend, or change any file. On failure, set sha to "" and describe it in error.`

const fixPreflightPrompt = d => `Resolve fix-mode inputs for Diff ${d.id} of plan ${plan} in the git repo ${repo}. Run every command with \`cd ${repo}\` first. MARKER is the literal string \`${marker(d.id)}\`.

- pass: 1 + the number of files named \`fix-${d.id}-<k>-brief.md\` in ${workDir} where <k> is all digits (0 if the directory is missing); ignore hand-written briefs such as \`fix-${d.id}-review-brief.md\`.
- briefPath: run \`${SCRIPTS}/gen-task-brief ${plan} ${d.id} ${workDir}/fix-${d.id}-<pass>-brief.md\` with <pass> substituted; set briefPath to the path it prints.
- acceptedShas: full SHAs from \`git log --fixed-strings --grep='${marker(d.id)}' --format=%H "$(${SCRIPTS}/diffstack base)"\`.
- provisionalShas: full SHAs from \`git log --fixed-strings --grep='${marker(d.id)}' --format=%H "$(${SCRIPTS}/diffstack base)..HEAD"\`.
- dirty: every path in \`git status --porcelain --untracked-files=all\`; untracked iff its status is \`??\`. For a rename, report the new path.
- fixTests: the \`**Tests** —\` line of the fix brief at ${fixBrief}, parsed exactly as the plan's: split on \`·\`, strip each entry's backticks; an entry starting with \`dotnet:\` becomes \`{runner: 'dotnet', entry}\` with entry the text after \`dotnet:\`, trimmed, otherwise verbatim (quotes kept); \`manual\` sets manual; every other entry goes verbatim into unrecognized. declared is true iff the fix brief has a \`**Tests**\` line; if not, runs and unrecognized are empty and manual is false.
- error: "" unless a command fails or the fix brief is unreadable; then describe it.

Change nothing except the brief file gen-task-brief writes.`

const foldPrompt = (d, s, sha) => `Fold a fix into Diff ${d.id}'s provisional commit ${sha} in ${repo}. This is the orchestrator's commit step under the Stack Acceptance Model in your CLAUDE.md; it overrides the project's "I stage and commit" default for this run.

1. Stage exactly these paths: ${s.filesChanged.map(f => f.path).join(', ')}. Confirm \`git diff --cached --name-only\` lists exactly those paths.
2. Run \`git history fixup ${sha} --update-refs=branches\`. It folds the staged index into ${sha} and restacks the commits above it.
3. Report the new HEAD sha; diffSha = the first SHA from \`git log --fixed-strings --grep='${marker(d.id)}' --format=%H "$(${SCRIPTS}/diffstack base)..HEAD"\`; the staged paths; and every other path still in \`git status --porcelain\`. Do not stage those.

Do not push, commit, amend, rebase, or change any file by any other means. If the fixup fails or conflicts, leave the repo as the command left it, set sha and diffSha to "", and describe the failure in error.`

// Code → verify → review with fix rounds. → {code, review} on green + LGTM, else {halt: stop record}.
// x: {tag, coder(feedback), pkg(code, round), review(diffFile)} → prompts.
async function codeVerifyReview(d, x) {
  let code, review, feedback = null
  // Each coder round reports only its own changes; packaging and staging need the union, or a file created in an
  // earlier round drops out of the review package and the commit.
  const changed = new Map()
  for (let round = 0; ; round++) {
    const tag = `${x.tag}${round ? ` r${round}` : ''}`

    code = await step(x.coder(feedback), { label: `code: ${tag}`, phase: 'Code', agentType: 'diff-coder', model: MODELS.coder, schema: STATUS })
    if (!code) return { halt: noResult('diff-coder', d) }
    for (const f of code.filesChanged || []) {
      const prev = changed.get(f.path)
      if (prev?.change === 'created' && f.change === 'deleted') changed.delete(f.path)
      else changed.set(f.path, prev?.change === 'created' ? { ...f, change: 'created' } : f)
    }
    code = { ...code, filesChanged: [...changed.values()] }
    const cg = coderGate(code)
    if (cg) return { halt: stop(cg, d) }

    const v = await step(verifyPrompt(d, p.solution), { label: `verify: ${tag}`, phase: 'Verify', agentType: 'general-purpose', model: MODELS.verify, schema: VERIFY })
    if (!v) return { halt: noResult('verify', d) }
    const vg = verifyGate(d, v)
    if (vg) return { halt: stop(vg, d) }
    const failures = verifyFailures(d, v)
    if (failures.length) {
      if (round >= MAX_FIX_ROUNDS) return { halt: stop({ gate: 'verify', detail: failures }, d) }
      log(`Diff ${d.id}: ${failures.length} build/test failure(s); fix round ${round + 1}`)
      feedback = { source: 'compile/test', items: failures }
      continue
    }

    const pkg = await step(x.pkg(code, round), { label: `package: ${tag}`, phase: 'Review', model: MODELS.mechanics, effort: 'low', schema: PACKAGE })
    if (!pkg) return { halt: noResult('review packaging', d) }
    review = await step(x.review(pkg.diffFile), { label: `review: ${tag}`, phase: 'Review', agentType: 'diff-reviewer', model: MODELS.reviewer, schema: VERDICT })
    if (!review) return { halt: noResult('diff-reviewer', d) }
    const rg = reviewGate(review)
    if (!rg) return { code, review }
    if (!rg.retry || round >= MAX_FIX_ROUNDS) return { halt: stop(rg, d) }
    log(`Diff ${d.id}: NEEDS_CHANGES; fix round ${round + 1}`)
    feedback = {
      source: 'review',
      items: review.findings.filter(f => f.severity !== 'suggestion').map(f => `${f.file}${f.line ? `:${f.line}` : ''} — ${f.summary}. Fix: ${f.fix}`),
    }
  }
}

// Fix mode: one follow-up pass on diff N, then stop. Refuses accepted diffs, and anything but the uncommitted tip
// or a single provisional commit for N.
async function runFix() {
  const d0 = p.diffs.find(x => x.id === fixId)
  const refuse = detail => stop({ gate: 'preflight', mode: 'fix', detail }, d0 ?? null)
  if (!d0) return refuse(`plan has no Diff ${fixId}`)
  if (d0.accepted) return refuse(`Diff ${fixId} is accepted (User sign-off checked); accepted diffs are not rewritten`)
  if (!st.initialized) return refuse('no acceptance ref; fix mode does not run diffstack init')

  phase('Fix preflight')
  const r = await step(fixPreflightPrompt(d0), { label: `fix preflight: diff ${fixId}`, phase: 'Fix preflight', model: MODELS.preflight, effort: 'low', schema: FIX })
  if (!r) return noResult('fix preflight', d0)
  if (r.error) return refuse(r.error)
  if (!r.briefPath) return refuse(`gen-task-brief produced no brief for Diff ${fixId}`)
  if (r.acceptedShas.length) return refuse(`Diff ${fixId} is at or below the accepted ref (${r.acceptedShas.map(s => s.slice(0, 10)).join(', ')}); accepted diffs are not rewritten`)
  if (r.provisionalShas.length > 1) return refuse(`Diff ${fixId} maps to ${r.provisionalShas.length} provisional commits (${r.provisionalShas.map(s => s.slice(0, 10)).join(', ')}); cannot pick a fold target`)
  const sha = r.provisionalShas[0] ?? null
  if (sha && r.dirty.length) return refuse(`working tree not clean; folding into ${sha.slice(0, 10)} needs a clean tree: ${r.dirty.map(f => f.path).join(', ')}`)
  if (!sha) {
    const tip = p.diffs.find(x => !x.accepted && !st.committedDiffIds.includes(x.id))
    if (!tip || tip.id !== fixId) return refuse(`Diff ${fixId} has no provisional commit and is not the next pending diff${tip ? ` (Diff ${tip.id})` : ''}`)
    if (!r.dirty.length) return refuse(`Diff ${fixId} has no provisional commit and the working tree holds no changes for it`)
  }

  const d = { ...d0, briefPath: r.briefPath, tests: r.fixTests.declared ? r.fixTests : d0.tests }
  log(`Fix pass ${r.pass} on Diff ${fixId}: ${sha ? `fold into ${sha.slice(0, 10)}` : 'uncommitted tip'}; tests from ${r.fixTests.declared ? 'fix brief' : 'plan'}`)
  const testErrors = planErrors([d], p.solution)
  if (testErrors.length) return refuse(testErrors)

  const fx = { pass: r.pass, sha }
  const untracked = sha ? [] : r.dirty.filter(f => f.untracked).map(f => f.path)
  const cvr = await codeVerifyReview(d, {
    tag: `fix ${d.id}`,
    coder: fb => fixCoderPrompt(d, fx, fb),
    pkg: (c, round) => packagePrompt(d, c, round, `${workDir}/fix-${d.id}-${r.pass}-r${round}.diff`, untracked),
    review: f => fixReviewPrompt(d, fx, f),
  })
  if (cvr.halt) return { ...cvr.halt, mode: 'fix' }
  const { code, review } = cvr

  if (sha) {
    const fold = await step(foldPrompt(d, code, sha), { label: `fold: diff ${d.id}`, phase: 'Publish', model: MODELS.mechanics, effort: 'low', schema: FOLD })
    if (!fold) return noResult('fold', d)
    if (!fold.sha) return stop({ gate: 'publish', mode: 'fix', detail: fold.error }, d)
    published.push({ id: d.id, sha: fold.diffSha, head: fold.sha, folded: true, verdict: review.verdict, reportFile: review.reportFile })
    issues.push(...diffIssues(d, code, review), ...fold.leftovers.map(text => ({ diff: d.id, source: 'unstaged', text })))
    log(`Fix folded into Diff ${d.id} (${sha.slice(0, 10)} → ${fold.diffSha.slice(0, 10)}); HEAD ${fold.sha.slice(0, 10)}`)
  } else {
    // The tip's earlier uncommitted work is part of diff N, so it is staged with this pass's files.
    const paths = [...new Set([...r.dirty.map(f => f.path), ...code.filesChanged.map(f => f.path)])]
    const pub = await step(publishPrompt(d, code, paths), { label: `publish: diff ${d.id}`, phase: 'Publish', model: MODELS.mechanics, effort: 'low', schema: PUBLISH })
    if (!pub) return noResult('publish', d)
    if (!pub.sha) return stop({ gate: 'publish', mode: 'fix', detail: pub.error }, d)
    published.push({ id: d.id, sha: pub.sha, verdict: review.verdict, reportFile: review.reportFile })
    issues.push(...diffIssues(d, code, review), ...pub.leftovers.map(text => ({ diff: d.id, source: 'unstaged', text })))
    log(`Diff ${d.id} committed provisionally (${pub.sha.slice(0, 10)}) after fix pass ${r.pass}`)
  }
  return stop({ gate: 'done', mode: 'fix' }, d)
}

// --- Run ---

phase('Preflight')
const p = await step(preflightPrompt(), { label: 'preflight', phase: 'Preflight', model: MODELS.preflight, effort: 'low', schema: PLAN })
if (!p) return noResult('preflight', null)
// Planning workflows call this mode to validate a draft against the same PLAN contract the run uses.
if (args.preflightOnly) return { gate: 'preflight', plan: p, errors: planErrors(p.diffs, p.solution) }
const st = p.repoState
if (fixBrief) return await runFix()
if (!st.clean) return stop({ gate: 'setup', detail: 'working tree not clean; resolve the tripping diff from the last run first' }, null)
// init marks every commit up to HEAD accepted, so only self-init on a branch with nothing to review yet.
if (!st.initialized) {
  if (st.aheadOfBase > 0)
    return stop({ gate: 'setup', detail: `${st.branch} is ${st.aheadOfBase} commit(s) ahead of ${baseRef} with no acceptance ref; review them, then run \`diffstack init\`` }, null)
  const init = await step(`In ${repo}, run \`${SCRIPTS}/diffstack init\`, then \`${SCRIPTS}/diffstack base\`. Return the SHA \`base\` prints; empty string if either command fails. Change nothing else.`,
    { label: 'diffstack init', phase: 'Preflight', model: MODELS.mechanics, effort: 'low', schema: INIT })
  if (!init || !init.sha) return stop({ gate: 'setup', detail: `diffstack init failed on ${st.branch}` }, null)
  log(`Initialized diffstack on ${st.branch} at ${init.sha.slice(0, 10)}`)
}

const horizon = args.horizon ?? p.horizon
const pending = p.diffs.filter(d => !d.accepted && !st.committedDiffIds.includes(d.id))
const briefless = pending.filter(d => !d.briefPath)
if (briefless.length) return stop({ gate: 'setup', detail: `no brief for diff(s) ${briefless.map(d => d.id).join(', ')}` }, null)
const testErrors = planErrors(pending, p.solution)
if (testErrors.length) return stop({ gate: 'preflight', detail: testErrors }, null)
log(`${pending.length} pending diff(s); ${st.provisionalCount} provisional; horizon ${horizon}`)

let count = st.provisionalCount
for (const d of pending) {
  if (count >= horizon) return stop({ gate: 'horizon' }, d)
  const cvr = await codeVerifyReview(d, {
    tag: `diff ${d.id}`,
    coder: fb => coderPrompt(d, fb),
    pkg: (c, round) => packagePrompt(d, c, round),
    review: f => reviewPrompt(d, f),
  })
  if (cvr.halt) return cvr.halt
  const { code, review } = cvr

  const pub = await step(publishPrompt(d, code), { label: `publish: diff ${d.id}`, phase: 'Publish', model: MODELS.mechanics, effort: 'low', schema: PUBLISH })
  if (!pub) return noResult('publish', d)
  if (!pub.sha) return stop({ gate: 'publish', detail: pub.error }, d)
  count++
  published.push({ id: d.id, sha: pub.sha, verdict: review.verdict, reportFile: review.reportFile })
  decisions.push(...code.keyDecisions.map(text => ({ id: d.id, text })))
  issues.push(...diffIssues(d, code, review), ...pub.leftovers.map(text => ({ diff: d.id, source: 'unstaged', text })))
  log(`Diff ${d.id} committed provisionally (${pub.sha.slice(0, 10)}); ${count}/${horizon}`)

  const kg = checkpointGate(d)
  if (kg) return stop(kg, d)
}
return stop({ gate: 'done' }, null)
