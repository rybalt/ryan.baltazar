export const meta = {
  name: 'diffstack',
  description: 'Run one run-ahead segment of a stacked-diff plan: code, verify, review, and provisionally commit each diff until a leash gate fires',
  whenToUse: 'Executing an approved stacked-diff plan under the Stack Acceptance Model. args: {plan, repo, project, base?, horizon?, models?, preflightOnly?} (absolute paths; base defaults to origin/main). Runs diffstack init itself on a branch with no commits beyond base. preflightOnly parses the plan and slices briefs without running the loop.',
  phases: [
    { title: 'Preflight', detail: 'parse plan, check repo state, slice briefs' },
    { title: 'Code', detail: 'diff-coder' },
    { title: 'Verify', detail: 'compile + declared tests via unity-editor' },
    { title: 'Review', detail: 'package + diff-reviewer' },
    { title: 'Publish', detail: 'provisional commit' },
  ],
}

// Each schema mirrors an existing text contract; field meanings live there, not here:
//   PLAN    ← CLAUDE_home.md "Sign-off Checklists" + "Test Scope in Plan Files"
//   STATUS  ← diff-coder.md "Output Format"
//   VERIFY  ← unity-editor.md "Reporting"
//   VERDICT ← diff-review/SKILL.md "Verdict block" + "Finding tags"

const PLAN = {
  type: 'object',
  properties: {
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
          tests: {
            type: 'object',
            description: 'Parsed `**Tests** —` line.',
            properties: {
              declared: { type: 'boolean', description: 'False if the diff has no `**Tests**` line.' },
              runs: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    platform: { type: 'string', enum: ['EditMode', 'PlayMode'] },
                    mockRuntime: { type: 'boolean' },
                    filter: { type: 'string', description: 'Empty for the full suite.' },
                  },
                  required: ['platform', 'mockRuntime', 'filter'],
                },
              },
              manual: { type: 'boolean' },
            },
            required: ['declared', 'runs', 'manual'],
          },
        },
        required: ['id', 'title', 'checkpoint', 'accepted', 'briefPath', 'tests'],
      },
    },
  },
  required: ['horizon', 'repoState', 'diffs'],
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
              col: { type: 'integer' },
              message: { type: 'string' },
            },
            required: ['file', 'line', 'message'],
          },
        },
        warningCount: { type: 'integer', minimum: 0 },
      },
      required: ['succeeded', 'errors', 'warningCount'],
    },
    testRuns: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          platform: { type: 'string', enum: ['EditMode', 'PlayMode'] },
          filter: { type: 'string', description: 'Empty for the full suite.' },
          passed: { type: 'integer', minimum: 0 },
          failed: { type: 'integer', minimum: 0 },
          skipped: { type: 'integer', minimum: 0 },
          durationSeconds: { type: 'number' },
          failures: {
            type: 'array',
            items: {
              type: 'object',
              properties: { test: { type: 'string' }, message: { type: 'string' } },
              required: ['test', 'message'],
            },
          },
        },
        required: ['platform', 'passed', 'failed', 'skipped', 'failures'],
      },
    },
    environmentIssues: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['native_lib_missing', 'no_display', 'editor_locked', 'editor_launch_failed', 'other'] },
          detail: { type: 'string' },
        },
        required: ['kind', 'detail'],
      },
    },
  },
  required: ['compile', 'testRuns', 'environmentIssues'],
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

// Gate helpers: return a leash-gate record to stop on, or null to continue.

function testRunsFor(d) {
  if (d.tests.declared) return d.tests.runs
  log(`Diff ${d.id}: no **Tests** line; defaulting to full EditMode suite`)
  return [{ platform: 'EditMode', mockRuntime: false, filter: '' }]
}

// Starter rule: runtime code needs PlayMode coverage. Stops rather than widening scope, since the
// plan assumed a narrower change than diff-coder made.
function scopeGate(d, s) {
  const touchesRuntime = s.filesChanged.some(f => /(^|\/)Runtime\//.test(f.path) && f.path.endsWith('.cs'))
  if (touchesRuntime && !testRunsFor(d).some(r => r.platform === 'PlayMode'))
    return { gate: 'premise', detail: `Diff ${d.id} changes Runtime/ code but declares no PlayMode run` }
  return null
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

// Environment issues stop the run instead of retrying diff-coder: no code change fixes a missing native lib.
function verifyGate(v) {
  // 'other' issues are usually informational notes from the verify agent; block on them only when the run
  // didn't actually verify anything (compile failed, or a declared run matched zero tests).
  const blocking = v.environmentIssues.filter(issue => issue.kind !== 'other')
  const unverified = !v.compile.succeeded || v.testRuns.some(run => run.passed + run.failed === 0)
  if (blocking.length || (unverified && v.environmentIssues.length)) return { gate: 'environment', detail: v.environmentIssues }
  return null
}

function verifyFailures(v) {
  if (!v.compile.succeeded) return v.compile.errors.map(e => `${e.file}:${e.line} — ${e.message}`)
  return v.testRuns.flatMap(r => r.failures.map(f => `[${r.platform}] ${f.test} — ${f.message}`))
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
const { plan, repo, project } = args ?? {}
const baseRef = (args && args.base) || 'origin/main'
if (!plan || !repo || !project) throw new Error('diffstack: args {plan, repo, project} are required absolute paths')
const MODELS = { preflight: 'sonnet', mechanics: 'haiku', coder: 'sonnet', verify: 'sonnet', reviewer: 'opus', ...(args.models ?? {}) }
const planBase = plan.split('/').pop().replace(/\.md$/, '')
const workDir = `${repo}/.claude/diffstack/${planBase}`

const published = []
const issues = []
const decisions = []
const stop = (g, d) => ({ ...g, at: d ? d.id : null, published, issues })
const noResult = (what, d) => stop({ gate: 'agent', detail: `${what} returned no result` }, d)

// --- Prompts ---

const preflightPrompt = () => `Read the stacked-diff plan at ${plan} and report the state of the git repo at ${repo}. Run every command with \`cd ${repo}\` first.

Plan: one entry per \`### Diff N\` heading, in order. \`checkpoint\`: the heading carries a \`checkpoint\` tag. \`accepted\`: the diff's \`- [x] User sign-off\` box is checked. \`tests\`: the diff's \`**Tests** —\` line, parsed per "Test Scope in Plan Files" in your CLAUDE.md. \`horizon\`: the plan header's \`Horizon: N\`, else 3.

Repo state:
- initialized: \`${SCRIPTS}/diffstack base\` exits 0.
- branch: \`git rev-parse --abbrev-ref HEAD\`.
- clean: \`git status --porcelain\` prints nothing.
- provisionalCount: \`${SCRIPTS}/diffstack count\`; 0 if not initialized.
- aheadOfBase: \`git rev-list --count ${baseRef}..HEAD\`.
- committedDiffIds: the <id> of every \`[diffstack ${planBase} diff <id>]\` line in \`git log --format=%B "$(${SCRIPTS}/diffstack base)..HEAD"\`; empty if not initialized.

For each diff that is neither accepted nor in committedDiffIds, run \`${SCRIPTS}/gen-task-brief ${plan} <id>\` and set briefPath to the path it prints. Otherwise briefPath is "".

Change nothing except the brief files gen-task-brief writes.`

const coderPrompt = (d, feedback) => {
  const interfaces = decisions.length
    ? decisions.map(x => `- Diff ${x.id}: ${x.text}`).join('\n')
    : 'None beyond what earlier commits on the branch show.'
  const base = `1. Where this diff fits: Diff ${d.id} (${d.title}) of plan ${planBase}. Earlier diffs are committed on branch HEAD of ${repo}; work in that repo.
2. Brief file: ${d.briefPath}. Read it first; it is your requirements.
3. Interfaces from earlier diffs:
${interfaces}
4. Ambiguity resolution: nothing pre-resolved. Return NEEDS_CONTEXT rather than guess.`
  if (!feedback) return base
  return `${base}

The working tree holds your previous attempt at this diff. Fix these ${feedback.source} findings in place; do not start over:
${feedback.items.map(x => `- ${x}`).join('\n')}`
}

const verifyPrompt = d => {
  const runs = testRunsFor(d).map(r =>
    `- ${r.platform}${r.mockRuntime ? ' (mock runtime: needs a display subsystem, so no -batchmode)' : ''}, filter: ${r.filter || '(full suite)'}`)
  return `Verify the Unity project at ${project}. It references the packages in ${repo} through file: paths, so it sees the current working tree.

1. Check compilation.
2. If it compiles, run these test runs in order:
${runs.join('\n')}

Report only; do not edit any file. Classify environment gaps per your Reporting rules, never as test failures.`
}

const packagePrompt = (d, s, round) => {
  const created = s.filesChanged.filter(f => f.change === 'created').map(f => f.path)
  const outfile = `${workDir}/review-${d.id}-${round}.diff`
  return `In ${repo}:
1. Mark new files so the working-tree diff includes them: \`git add -N\` each of these paths, plus its \`.meta\` sibling if one exists: ${created.length ? created.join(', ') : '(none)'}.
2. Run \`${SCRIPTS}/gen-review-package ${outfile}\`.
Return diffFile = ${outfile}. Change nothing else.`
}

const reviewPrompt = (d, diffFile) => `Review package for Diff ${d.id} of plan ${planBase}:
- DIFF_FILE: ${diffFile}
- BRIEF_FILE: ${d.briefPath}
- GLOBAL_CONSTRAINTS: none
Mode: --compact.`

const publishPrompt = (d, s) => `Commit Diff ${d.id} provisionally in ${repo}. This is the orchestrator's commit step under the Stack Acceptance Model in your CLAUDE.md; it overrides the project's "I stage and commit" default for this run.

1. Stage exactly these paths, plus the \`.meta\` sibling of each created or deleted path if git sees one: ${s.filesChanged.map(f => f.path).join(', ')}.
2. Commit with this message, passed through a heredoc:

${d.title}

[diffstack ${planBase} diff ${d.id}]

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

3. Report the new HEAD sha, the staged paths, and every other path still in \`git status --porcelain\`. Do not stage those.

Do not push, amend, or change any file. On failure, set sha to "" and describe it in error.`

// --- Run ---

phase('Preflight')
const p = await step(preflightPrompt(), { label: 'preflight', phase: 'Preflight', model: MODELS.preflight, effort: 'low', schema: PLAN })
if (!p) return noResult('preflight', null)
// Planning workflows call this mode to validate a draft against the same PLAN contract the run uses.
if (args.preflightOnly) return { gate: 'preflight', plan: p }
const st = p.repoState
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
log(`${pending.length} pending diff(s); ${st.provisionalCount} provisional; horizon ${horizon}`)

let count = st.provisionalCount
for (const d of pending) {
  if (count >= horizon) return stop({ gate: 'horizon' }, d)
  let code, review, feedback = null
  for (let round = 0; ; round++) {
    const tag = `diff ${d.id}${round ? ` r${round}` : ''}`

    code = await step(coderPrompt(d, feedback), { label: `code: ${tag}`, phase: 'Code', agentType: 'diff-coder', model: MODELS.coder, schema: STATUS })
    if (!code) return noResult('diff-coder', d)
    const cg = coderGate(code) ?? scopeGate(d, code)
    if (cg) return stop(cg, d)

    const v = await step(verifyPrompt(d), { label: `verify: ${tag}`, phase: 'Verify', agentType: 'unity-editor', model: MODELS.verify, schema: VERIFY })
    if (!v) return noResult('unity-editor', d)
    const vg = verifyGate(v)
    if (vg) return stop(vg, d)
    const failures = verifyFailures(v)
    if (failures.length) {
      if (round >= MAX_FIX_ROUNDS) return stop({ gate: 'verify', detail: failures }, d)
      log(`Diff ${d.id}: ${failures.length} compile/test failure(s); fix round ${round + 1}`)
      feedback = { source: 'compile/test', items: failures }
      continue
    }

    const pkg = await step(packagePrompt(d, code, round), { label: `package: ${tag}`, phase: 'Review', model: MODELS.mechanics, effort: 'low', schema: PACKAGE })
    if (!pkg) return noResult('review packaging', d)
    review = await step(reviewPrompt(d, pkg.diffFile), { label: `review: ${tag}`, phase: 'Review', agentType: 'diff-reviewer', model: MODELS.reviewer, schema: VERDICT })
    if (!review) return noResult('diff-reviewer', d)
    const rg = reviewGate(review)
    if (!rg) break
    if (!rg.retry || round >= MAX_FIX_ROUNDS) return stop(rg, d)
    log(`Diff ${d.id}: NEEDS_CHANGES; fix round ${round + 1}`)
    feedback = {
      source: 'review',
      items: review.findings.filter(f => f.severity !== 'suggestion').map(f => `${f.file}${f.line ? `:${f.line}` : ''} — ${f.summary}. Fix: ${f.fix}`),
    }
  }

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
