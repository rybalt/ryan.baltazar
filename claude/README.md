# Claude Code Configuration

Global [Claude Code](https://docs.anthropic.com/en/docs/claude-code) configuration, in two modules.

## `claude/`: every machine

| File | Deployed to | What it is |
|---|---|---|
| `CLAUDE_home.md` | `~/.claude/CLAUDE.md` | Preferences loaded into every session. |
| `scripts/` | `~/.claude/scripts` | `session-wrap-hook`. |
| `statusline.sh` | `~/.claude/statusline.sh` | Status line: cwd, git, model, context, prompt cache, cost. |
| `skills/*` | `~/.claude/skills/*`, one link each | `session-wrap`, `session-begin`, `session-retro`, `wiki-librarian`, `techwrite`, `classify-changes`, `debug-instrumentation`, `stack-map`. |

Deploying also links `~/.claude/skills/rbf` to `~/src/rb-forge/.claude/skills/rbf` when that checkout exists.

`CLAUDE_home.md` sets defaults. A repo's own `CLAUDE.md` wins where it defines its own dev loop or names where
documents go.

## `claude-work/`: the work machine only

| File | Deployed to | What it is |
|---|---|---|
| `rules/work.md` | `~/.claude/rules/work.md` | The Unity wiki rule and the diffstack dev loop. Claude Code loads every file in `~/.claude/rules/` beside `CLAUDE.md`. |
| `agents/` | `~/.claude/agents/` | `diff-coder`, `diff-reviewer`. |
| `skills/diff-review` | `~/.claude/skills/diff-review` | The review skill `diff-reviewer` runs. |
| `workflows/`, `scripts/` | not linked | `diffstack.js`, `diffstack-dotnet.js` and the scripts they call (`diffstack`, `gen-task-brief`, `gen-review-package`). They run from the repo path. |

Deselect `claude-work` on a personal machine: `./deploy/deploy.py --all` includes it.

## Not tracked: `~/.claude/settings.json`

It differs per machine and can hold API keys. Two things in it have to be set by hand:

- `statusLine`: `{"type": "command", "command": "~/.claude/statusline.sh"}`.
- Session wrap: the `SessionEnd`, `PreCompact`, `Stop`, `UserPromptSubmit` and `SessionStart` hooks call
  `~/.claude/scripts/session-wrap-hook` with `end`, `compact`, `stop`, `prompt` and `start`.

## The wiki: `~/pkm`

The session skills, `wiki-librarian` and the wrap hook all use `~/pkm`. Link it by hand to the machine's wiki
(`ln -s ~/src/rb-wiki ~/pkm`). `SESSION_WRAP_PKM` overrides it for the hook. A wiki describes its topic kinds in
`_pkm.md` at its root (format: `skills/session-wrap/references/pkm-config-example.md`); without that file the skills
keep a journal only.

## Shell tool dependencies

```sh
brew install ripgrep fd sd jq yq tree tokei
```
