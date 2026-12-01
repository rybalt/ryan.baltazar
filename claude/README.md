# Claude Code Configuration

Global [Claude Code](https://docs.anthropic.com/en/docs/claude-code) configuration, in two modules.

## `claude/`: every machine

| File | Deployed to | What it is |
|---|---|---|
| `CLAUDE_home.md` | `~/.claude/CLAUDE.md` | Preferences loaded into every session. |
| `scripts/` | `~/.claude/scripts` | `session-wrap-hook`. |
| `statusline.sh` | `~/.claude/statusline.sh` | Status line: cwd, git, model, context, prompt cache, cost. |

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
- Session wrap: `env.SESSION_WRAP_PKM` names the wiki the wraps go to (the script defaults to the work wiki), and the
  `SessionEnd`, `PreCompact`, `Stop`, `UserPromptSubmit` and `SessionStart` hooks call
  `~/.claude/scripts/session-wrap-hook` with `end`, `compact`, `stop`, `prompt` and `start`. The hook needs a
  `/session-wrap` skill, which lives with the wiki.

## Shell tool dependencies

```sh
brew install ripgrep fd sd jq yq tree tokei
```
