# Neovim Config Rewrite — Implementation Plan

Replace the LazyVim-based config with a self-owned config, in place. lazy.nvim stays as the plugin manager
(`lazy-lock.json` included); LazyVim, mason, and the C# LSP stack go. Target: Neovim 0.12.4.

Horizon: 3

Primary input: the config audit at `/tmp/nvim-audit.md` (2026-12-14). Port source is the **main checkout working
tree** `/opt/UnitySrc/repos/rybalt/nvim`, not this worktree's committed copy: `navigation.lua` there has uncommitted
edits newer than `HEAD` (the tmux-only version; the committed one is the abandoned WezTerm variant).

## Goals

1. Zero `LazyVim` references: no `LazyVim.*` calls, no `lazyvim.json`, no LazyVim plugin import.
2. Every plugin and keymap is declared in this repo and justified by a stated use: markdown editing/research, Claude
   Code collaboration, quick edits. Rider handles C#/C++.
3. Native LSP (`vim.lsp.config` / `vim.lsp.enable`), `lua_ls` only. 0.11+ default LSP keymaps.
4. External binaries come from Homebrew on `PATH`. No mason.
5. Pickers scope to the buffer's git root via `vim.fs.root`. All umbrella / `.projectile` / cwd-override machinery goes.
6. Every diff leaves a launchable nvim.

## Architecture

Load order: `init.lua` → `config.options` (leader, options) → `config.lazy` (bootstrap + `{ import = "plugins" }`) →
`config.lsp` → `config.keymaps` → `config.autocmds`. Keymaps and autocmds load synchronously after `lazy.setup`, so
`Snacks` is available (snacks is `lazy = false, priority = 1000`).

| Component | Lives in | Notes |
|---|---|---|
| Entry | [init.lua](init.lua) | Six `require`s, in the order above |
| Commands | [lua/rb/commands.lua](lua/rb/commands.lua) | `:Rb` user command + subcommand registry; specs call `register(name, spec)` |
| Bootstrap | [lua/config/lazy.lua](lua/config/lazy.lua) | lazy.nvim clone + `setup`; checker on, notify off; rtp trims carried |
| Options | [lua/config/options.lua](lua/config/options.lua) | Carried LazyVim subset + user options + Neovide block |
| Keymaps | [lua/config/keymaps.lua](lua/config/keymaps.lua) | Carried LazyVim subset + user maps; plugin-owned maps stay in specs |
| Autocmds | [lua/config/autocmds.lua](lua/config/autocmds.lua) | Carried LazyVim subset + markdown/text block + unconceal hack |
| LSP | [lua/config/lsp.lua](lua/config/lsp.lua), [lsp/lua_ls.lua](lsp/lua_ls.lua) | `vim.diagnostic.config`, `vim.lsp.enable("lua_ls")` (Diff 2) |
| Hunks | [lua/rb/hunks.lua](lua/rb/hunks.lua) | `changed_ranges(buf)`: line ranges differing from HEAD (staged, unstaged, unsaved); `nil, "untracked"` when no HEAD version; `markdown_targets` widens them to paragraphs / list items; `crosses_literal` flags ranges a string / comment / fence straddles (Diff 2) |
| Root | [lua/rb/root.lua](lua/rb/root.lua) | `git()` = `vim.fs.root(buf, ".git") or vim.fn.getcwd()`; used by picker, explorer, lualine, git (Diff 3) |
| Plugin specs | [lua/plugins/](lua/plugins/) | One file per concern (table below) |

Final `lua/plugins/` layout:

| File | Plugins | Diff |
|---|---|---|
| `snacks.lua` | snacks.nvim (+ picker/explorer/zen config and curated keys) | 1, 3 |
| `colorscheme.lua` | catppuccin | 1, 4 |
| `dark-mode.lua` | auto-dark-mode.nvim | unchanged |
| `lualine.lua` | lualine.nvim | 1, 4 |
| `treesitter.lua` | nvim-treesitter (main) | 2 |
| `blink.lua` | blink.cmp, friendly-snippets | 1, 2 |
| `lsp.lua` | lazydev.nvim | 2 |
| `format.lua` | conform.nvim | 2 |
| `markdown.lua` | render-markdown.nvim, mini.icons | 1, 2, 3, 4 |
| `whichkey.lua` | which-key.nvim | 3 |
| `claude.lua` | claudecode.nvim | 4 |
| `navigation.lua` | smart-splits.nvim | 4 |
| `git.lua` | gitsigns.nvim, diffview.nvim | 5 |

### Plugin disposition

Kept (user decision): lazy.nvim, snacks.nvim, blink.cmp, nvim-treesitter, conform.nvim, render-markdown.nvim,
claudecode.nvim, catppuccin, auto-dark-mode.nvim, lualine.nvim, smart-splits.nvim, gitsigns.nvim, diffview.nvim.

Kept (plan decision — veto here):

| Plugin | Why |
|---|---|
| which-key.nvim | The leader set changes substantially from LazyVim's; group hints make the curated set discoverable during the transition. One spec holds all group labels, replacing the `{ "<leader>a", nil, desc = ... }` hack in `claude.lua`. Cost: one plugin, `timeoutlen = 300`. If dropped, restore `timeoutlen` to 1000 and use `Snacks.picker.keymaps()` (`<leader>sk`) for lookup. |
| lazydev.nvim | Feeds `lua_ls` the runtime + plugin library paths on demand. The static alternative (`workspace.library = { vim.env.VIMRUNTIME }`) misses plugin types (`Snacks`, `vim.uv`). |
| mini.icons | Icon provider for render-markdown, snacks picker, lualine (`mock_nvim_web_devicons()`). |
| friendly-snippets | blink's default snippet source; current behavior. Veto to drop snippets entirely. |

Dropped:

| Plugin | Rationale (audit §1, §6) |
|---|---|
| LazyVim, tokyonight, bufferline, mini.pairs, persistence, noice, nui | Framework / already disabled / orphaned |
| mason.nvim, mason-lspconfig.nvim | Replaced by brew binaries on `PATH` |
| nvim-lspconfig | One server; [lsp/lua_ls.lua](lsp/lua_ls.lua) carries its 15-line definition |
| roslyn.nvim, roslyn-filewatch.nvim | C# LSP dropped; Rider owns C# |
| zen-mode.nvim | Replaced by `Snacks.zen` (same `<leader>uz`, width 120) |
| neogit, gitlinker.nvim, plenary.nvim | Git = diffview + gitsigns + `Snacks.gitbrowse`; plenary had no other dependent |
| flash.nvim | No customization, no evidence of use. `s`/`S` revert to native substitute |
| mini.ai | No customization; native text objects + treesitter cover markdown/Lua edits |
| ts-comments.nvim | Native `gc` (0.10+) covers it; only adds embedded-language commentstrings (JSX) |
| todo-comments.nvim | No customization; `<leader>st` unused |
| trouble.nvim | `<leader>sd` diagnostics picker + native quickfix cover it |
| grug-far.nvim | `<leader>/` grep → quickfix → `:cdo` covers search/replace |
| nvim-lint | No linters configured |
| nvim-ts-autotag | User spec only gates it; no HTML/JSX editing; `markdown` in its ft list is noise |
| nvim-treesitter-textobjects | Only LazyVim's default `]f`/`]c`/`]a` maps; no customization |

### Carried LazyVim defaults (veto list)

Source: `~/.local/share/nvim/lazy/LazyVim/lua/lazyvim/config/{options,keymaps,autocmds}.lua`. Everything not listed
here is dropped.

**Options**

| Kept | Dropped (why) |
|---|---|
| `mapleader=" "`, `maplocalleader="\\"` | `termguicolors` (0.10+ auto-detects) |
| `autowrite`, `confirm`, `undofile`, `undolevels=10000`, `updatetime=200` | `cmdheight` (0 was for noice; default 1 is what the user restored) |
| `clipboard = SSH ? "" : "unnamedplus"` (supersedes user's unconditional pin) | `autochdir=false` (Neovim default) |
| `completeopt="menu,menuone,noselect"`, `pumheight=10`, `pumblend=10`, `winblend=10` | `sessionoptions` (no session plugin) |
| `conceallevel=2`, `list`, `fillchars` (fold glyphs, `diff="╱"`, `eob=" "`) | `vim.g.{snacks_animate,lazyvim_*,ai_cmp,root_spec,root_lsp_ignore,deprecation_warnings,trouble_lualine}` |
| `cursorline`, `number`, `relativenumber`, `ruler=false`, `showmode=false`, `signcolumn="yes"`, `laststatus=3` | |
| `expandtab`, `shiftwidth=2`, `tabstop=2`, `shiftround`, `smartindent` | |
| `foldlevel=99`, `foldmethod="indent"`, `foldtext=""` (treesitter buffers switch to `expr` in Diff 2) | |
| `formatoptions="jcroqlnt"`, `formatexpr` → `v:lua.require'conform'.formatexpr()` (Diff 2) | |
| `grepprg="rg --vimgrep"`, `grepformat="%f:%l:%c:%m"`, `ignorecase`, `smartcase`, `inccommand="nosplit"` | |
| `jumpoptions="view"`, `mouse="a"`, `scrolloff=4`, `sidescrolloff=8`, `smoothscroll`, `splitkeep="screen"` | |
| `splitbelow`, `splitright`, `winminwidth=5`, `virtualedit="block"`, `wildmode="longest:full,full"` | |
| `wrap=false`, `linebreak`, `spelllang={"en"}`, `shortmess+=WIcC`, `timeoutlen=300` | |
| `statuscolumn` → `%!v:lua.require'snacks.statuscolumn'.get()` | |
| `vim.g.markdown_recommended_style=0`; `vim.g.autoformat` dropped (Diff 2: no format-on-save) | |

**Autocmds**

| Kept | Notes |
|---|---|
| `checktime` on FocusGained/TermClose/TermLeave | Needed when Claude edits files under you |
| highlight on yank (`vim.hl.on_yank()`) | |
| resize splits on VimResized | |
| last cursor location on BufReadPost (skip `gitcommit`) | |
| `close_with_q` | List trimmed to `help`, `qf`, `checkhealth`, `gitsigns-blame`, `startuptime`, `man` |
| `man` buffers unlisted | |
| `wrap_spell`: `text`, `gitcommit`, `markdown` → `spell`; `text`, `gitcommit` → `wrap` | Markdown stays `nowrap`: the user's FileType block runs after and wins, as today |
| `json_conceal` (`conceallevel=0` for json/jsonc/json5) | |
| `auto_create_dir` on BufWritePre | |

**Keymaps**

| Kept | Dropped (why) |
|---|---|
| `j`/`k`/`<Down>`/`<Up>` → `gj`/`gk` when no count | `<C-h/j/k/l>` window nav (smart-splits owns them) |
| `<C-Up/Down/Left/Right>` resize | `[b`/`]b`, `[q`/`]q` (0.11 native defaults) |
| `<A-j>`/`<A-k>` move lines (n/i/v) | `]d`/`[d` (0.11 native; LazyVim's added `float = true`) |
| `<S-h>`/`<S-l>` prev/next buffer; `<leader>bb`, ``<leader>` `` alternate buffer | `<leader>K` keywordprg |
| `<leader>bd`/`<leader>bo` (`Snacks.bufdelete`), `<leader>bD` `:bd` | `<leader>gg/gG` lazygit, `<leader>gL/gl/gb/gf` git-log pickers (diffview replaces) |
| `<esc>` clears hlsearch + `vim.snippet.stop()` (n/i/s) | `<leader>ft`/`<leader>fT`/`<C-/>` terminal (Claude runs in tmux) |
| `<leader>ur` redraw/nohl/diffupdate | `<leader><tab>*` tab maps (tmux windows) |
| saner `n`/`N` (`zv`) | `<leader>L` changelog, `<localleader>r` Lua run, `<leader>dp*` profiler |
| undo breakpoints on `,` `.` `;` in insert | `<leader>uA/uT/uD/ua/uS/ug` toggles (tabline, treesitter, dim, animate, scroll, indent) |
| `<C-s>` save (i/x/n/s) — shadows 0.11 insert-mode signature help, as today | |
| visual `<`/`>` keep selection; `gco`/`gcO` add comment below/above | |
| `<leader>l` Lazy, `<leader>fn` new file, `<leader>qq` quit all | |
| `<leader>xl`/`<leader>xq` toggle loclist/quickfix | |
| `<leader>cd` line diagnostics; `]e`/`[e`, `]w`/`[w` severity jumps | |
| `<leader>cf` → `:Rb format` (no autoformat toggles) — Diff 2 | |
| toggles: `<leader>us` spell, `uw` wrap, `uL` relnum, `ul` number, `ud` diagnostics, `uc` conceal, `ub` background, `uh` inlay hints | |
| `<leader>ui` inspect pos, `<leader>uI` inspect tree | |
| `<leader>-`/`<leader>\|` split, `<leader>wd` close window, `<leader>wm`/`<leader>uZ` zoom, `<leader>uz` zen | |
| `<leader>gB`/`<leader>gY` gitbrowse open/copy — Diff 5 | |

### Curated snacks keymaps (Diff 3)

`R` = `require("rb.root").git()`.

| Key | Action |
|---|---|
| `<leader><space>`, `<leader>ff` | `Snacks.picker.files({ cwd = R })` |
| `<leader>/`, `<leader>sg` | `Snacks.picker.grep({ cwd = R })` |
| `<leader>sw` (n, x) | `Snacks.picker.grep_word({ cwd = R })` |
| `<leader>,` | buffers |
| `<leader>fr` | recent files |
| `<leader>fc` | files in `stdpath("config")` |
| `<leader>e` | `Snacks.explorer({ cwd = R })` (`<leader>E` dropped: was identical) |
| `<leader>sb` | buffer lines |
| `<leader>sd` / `<leader>sD` | diagnostics / buffer diagnostics |
| `<leader>sh` / `<leader>sk` | help / keymaps |
| `<leader>ss` | LSP document symbols |
| `<leader>sq` | quickfix list |
| `<leader>sR` | resume |
| `<leader>gs` | git status picker (cwd = R) |

### Required installs

The user runs these; the agent does not. Mason-installed binaries vanish from `PATH` once mason goes (mason prepends
`~/.local/share/nvim/mason/bin` only while loaded).

```sh
brew install tree-sitter-cli lua-language-server stylua prettier shfmt
```

| Binary | Needed by | Diff |
|---|---|---|
| `tree-sitter` (formula `tree-sitter-cli`, ≥ 0.26.1) | nvim-treesitter main: parser builds | 2 |
| `lua-language-server` | `lua_ls` | 2 |
| `stylua` | conform `lua` | 2 |
| `prettier` | conform `markdown` | 2 |
| `shfmt` | conform `sh` (current behavior; veto to drop) | 2 |
| `rg`, `fd`, `cc`, `git` | picker, treesitter builds | present |

`fish_indent` ships with fish.

## Workflow

Branch `nvim/rewrite` in worktree `/opt/UnitySrc/repos/rybalt-nvim-rewrite`. The live config (`~/.config/nvim` →
main checkout) stays untouched until the user ff-merges.

One-time test setup (user):

```sh
ln -s /opt/UnitySrc/repos/rybalt-nvim-rewrite/nvim ~/.config/nvim-rewrite
```

`NVIM_APPNAME=nvim-rewrite` isolates config, data (`~/.local/share/nvim-rewrite`), state, and cache. The first launch
clones every plugin fresh. Neovide: `NVIM_APPNAME=nvim-rewrite neovide`.

### Headless checks

Referenced by every diff's **Tests** line. Run from the worktree root.

```sh
export NVIM_APPNAME=nvim-rewrite
# H1 install: install missing plugins at lockfile commits (no updates); rewrites lazy-lock.json
nvim --headless "+Lazy! install" +qa
# H2 startup: open a markdown file, wait past VeryLazy, fail on any error in :messages
nvim --headless nvim/PLAN.md +'lua vim.defer_fn(function()
  local m = vim.api.nvim_exec2("messages", { output = true }).output
  if m:find("E%d+:") or m:find("[Ee]rror") then io.stderr:write(m, "\n") vim.cmd("cquit") else vim.cmd("qa!") end
end, 2500)'
# H3 no LazyVim calls (Diff 1+); full-text match is empty from Diff 6
rg -n 'LazyVim\.' nvim -g '!PLAN.md'
# H4 health: write report, list ERROR lines (expect none)
nvim --headless +'Lazy load blink.cmp conform.nvim' +'checkhealth <modules>' +'w! /tmp/nvim-rewrite-health.txt' +qa; rg -n 'ERROR' /tmp/nvim-rewrite-health.txt
# H5 keymap presence: assert each listed lhs resolves
nvim --headless +'lua for _, k in ipairs({ <lhs...> }) do assert(vim.fn.maparg(k, "n") ~= "", k) end' +qa
```

Every diff carries `manual`, so each gates for user sign-off like a `checkpoint`; the horizon rarely binds.

### Cutover (after the stack is accepted)

1. In the main checkout, discard the uncommitted `csharp.lua` / `navigation.lua` edits (`csharp.lua` is deleted;
   `navigation.lua` lands via Diff 4), then ff-merge `nvim/rewrite`.
2. Plain `nvim`: `:Lazy clean`, then `:Lazy restore`. Parsers rebuild under `~/.local/share/nvim/site`.
3. Optional: `rm -rf ~/.local/share/nvim/mason ~/.local/share/nvim/lazy/LazyVim`; remove `~/.config/nvim-rewrite`
   and `~/.local/share/nvim-rewrite`.

---

# Diff stack

Each diff's sign-off ends with `[ ] User sign-off`. Diff 1 is a `checkpoint`.

### Diff 1: Skeleton — own bootstrap, LazyVim removed `checkpoint`

Replace the LazyVim import with a self-owned lazy.nvim setup, carry the vetted defaults (tables above) into
`config/*`, and remove or fix every spec coupled to LazyVim or mason. Plugins that need no LazyVim glue keep loading
unchanged.

**Files**
- Modify: [init.lua](init.lua) — `require` options, lazy, keymaps, autocmds (lsp added in Diff 2)
- Rewrite: [lua/config/lazy.lua](lua/config/lazy.lua) — bootstrap kept; `spec = { { import = "plugins" } }`;
  `defaults = { lazy = false, version = false }`; `install.colorscheme = { "catppuccin", "habamax" }`; checker
  `{ enabled = true, notify = false }`; `change_detection.notify = false`; rtp `disabled_plugins` carried; template
  comments dropped
- Rewrite: [lua/config/options.lua](lua/config/options.lua) — carried options + user's Neovide block and
  `winblend`/`pumblend`; drop `autochdir`, the clipboard re-pin (superseded), `cmdheight`, stale `rb/workspace.lua`
  comment
- Rewrite: [lua/config/keymaps.lua](lua/config/keymaps.lua) — carried keymaps except Diff 2's format maps; user's
  scrollwheel + Neovide `<D-*>` maps verbatim
- Rewrite: [lua/config/autocmds.lua](lua/config/autocmds.lua) — carried autocmds (augroup prefix `rb_`), then the
  user's unconceal hack and markdown/text block verbatim; `require("rb.homepage").setup()` stays until Diff 6
- New: [lua/plugins/snacks.lua](lua/plugins/snacks.lua) — `lazy = false, priority = 1000`; enable `bigfile`,
  `quickfile`, `statuscolumn`, `indent` (`animate.enabled = false`), `scope`; picker/explorer config stays in
  `picker.lua` until Diff 3
- Modify: [lua/plugins/colorscheme.lua](lua/plugins/colorscheme.lua) — delete the `LazyVim/LazyVim` block; `config`
  runs `setup(opts)` then `vim.cmd.colorscheme("catppuccin")`
- Modify: [lua/plugins/lualine.lua](lua/plugins/lualine.lua) — interim: static
  `opts = { options = { theme = "auto", globalstatus = true } }` (stock sections); full port in Diff 4
- Modify: [lua/plugins/blink.lua](lua/plugins/blink.lua) — add `version = "1.*"` (prebuilt fuzzy binary; LazyVim
  supplied it) and `event = { "InsertEnter", "CmdlineEnter" }`; remainder unchanged until Diff 2
- Modify: [lua/plugins/markdown.lua](lua/plugins/markdown.lua) — delete the `mason-org/mason.nvim` block
- Delete: `lazyvim.json`, `lua/plugins/{disabled,noice,dashboard,indent,csharp,autotag}.lua`

**Notes**
- `disabled.lua`/`noice.lua`/`dashboard.lua` only disable LazyVim-provided plugins; snacks modules are off unless
  enabled, so the trims need no replacement. `indent.lua`'s `animate = false` moves into `snacks.lua`.
- `csharp.lua` goes here, not later: it configures LazyVim's `nvim-lspconfig` opts and needs mason's registry.
  `autotag.lua` goes with the other LazyVim-core plugins that vanish with the import (veto → re-add in Diff 2).
- Expected gaps until later diffs, all acceptable for launchability: no nvim-treesitter (Neovim's bundled `lua`,
  `markdown`, `markdown_inline`, `vim`, `vimdoc`, `query`, `c` parsers still serve render-markdown), no LSP, LazyVim
  picker keys other than `picker.lua`'s `<leader><space>`/`<leader>e`/`<leader>E`, stock lualine.
- `lazy-lock.json` is rewritten by H1; LazyVim-only entries drop out once the lockfile is written.

**Tests** — `headless: H1` · `headless: H2` · `headless: H3` · `headless: H4 (lazy, snacks)` · `headless: H5 (<leader>bd, <leader>us, <leader>uz, <leader>l, <leader><space>)` · `manual`

#### Sign-off

- [x] `lazyvim.json` and the six listed plugin files are gone; `rg -n 'LazyVim\.' nvim -g '!PLAN.md'` is empty
- [x] `lua/config/lazy.lua` imports only `plugins`; no `LazyVim/LazyVim` spec anywhere
- [x] Every option/autocmd/keymap in the "Kept" tables (except Diff 2's format items) is present; none from "Dropped"
- [x] H1 exits 0; H2 exits 0 with no errors on a markdown file
- [x] H4 `lazy`/`snacks` report no ERROR
- [x] `lazy-lock.json` has no LazyVim, mason, roslyn, nvim-lspconfig, or LazyVim-core-only entries
- [x] Manual (`NVIM_APPNAME=nvim-rewrite nvim` and `... neovide`): catppuccin follows OS appearance; Neovide padding,
      blur, `<D-v>`/`<D-s>` work; `<C-h/j/k/l>` crosses tmux panes; markdown opens nowrap, no line numbers, links raw;
      `<leader><space>` and `<leader>e` open; `<leader>a*` Claude keys exist; `:messages` clean
- [x] User sign-off

### Diff 2: Editing core — treesitter, blink, native LSP, conform

**Files**
- New: [lua/plugins/treesitter.lua](lua/plugins/treesitter.lua) — `nvim-treesitter/nvim-treesitter`,
  `branch = "main"`, `lazy = false` (main branch does not support lazy loading), `build = ":TSUpdate"`. `config`:
  `require("nvim-treesitter").install(PARSERS)` (async; no-op for installed); FileType autocmd: `pcall(vim.treesitter.start, buf)`;
  if `vim.treesitter.query.get(lang, "indents")` → `indentexpr = "v:lua.require'nvim-treesitter'.indentexpr()"`;
  if `folds` query → `foldmethod = "expr"`, `foldexpr = "v:lua.vim.treesitter.foldexpr()"`
- Rewrite: [lua/plugins/blink.lua](lua/plugins/blink.lua) — effective opts of today's LazyVim-extra + user merge,
  declared explicitly (table below); hand-rolled debounce replaced by built-ins, see DQ
- New: [lsp/lua_ls.lua](lsp/lua_ls.lua) — `cmd = { "lua-language-server" }`, `filetypes = { "lua" }`,
  `root_markers = { ".luarc.json", ".luarc.jsonc", ".stylua.toml", "stylua.toml", ".git" }`, settings carried from
  LazyVim (`workspace.checkThirdParty = false`, `codeLens.enable`, `completion.callSnippet = "Replace"`,
  `doc.privateName = { "^_" }`, `hint` block)
- New: [lua/config/lsp.lua](lua/config/lsp.lua) — `vim.diagnostic.config` (underline, `update_in_insert = false`,
  `virtual_text = { spacing = 4, source = "if_many", prefix = "●" }`, `severity_sort`, sign glyphs); LspAttach:
  enable inlay hints iff supported; `vim.lsp.enable("lua_ls")`
- New: [lua/plugins/lsp.lua](lua/plugins/lsp.lua) — `folke/lazydev.nvim`, `ft = "lua"`, library: `${3rd}/luv/library`
  (`vim%.uv`), `snacks.nvim` (`Snacks`), `lazy.nvim`
- New: [lua/plugins/format.lua](lua/plugins/format.lua) — conform; `cmd = "ConformInfo"` (no `BufWritePre` trigger);
  `formatters_by_ft = { lua = { "stylua" }, markdown = { "prettier" }, sh = { "shfmt" }, fish = { "fish_indent" } }`;
  prettier `--print-width 120 --prose-wrap always` via `prepend_args` (moved from `markdown.lua`); no
  `format_on_save`; `init` sets `formatexpr` and registers the `format` subcommand (range- and bang-aware;
  `lsp_format = "fallback"`, `async = false`, `timeout_ms = 3000`; `vim.notify` names the formatter, WARN if none).
  `:Rb format` formats only lines changed vs HEAD; `:Rb format!` the whole buffer (`conform.format`); an explicit
  range exactly that range; untracked / non-repo files the whole buffer; no changes → "no changed hunks". Hunk and
  range mode format each target in isolation, bottom-up: strip the common indent, `conform.format_lines` (stylua
  `--column-width` / prettier `--print-width` narrowed by that indent; stylua indent type/width matched to it unless
  its config sets them), re-indent, splice over exactly that range, so lines outside targets can't change
  (`conform.format({ range })` can't promise that: it applies `range_args` formatters' output unrestricted and widens
  over paired diffs, `runner.lua:271`). Skips leave the range as is: a syntax error (`parse error`; other failures
  `formatter error: <stderr>`); a target that a string / comment / heredoc crosses at either edge (`string/comment`)
  or, in markdown, a fence / front matter partially overlaps (`fence/front matter`), per treesitter. LSP-only
  filetypes use `vim.lsp.buf.format({ range })` iff a client supports `rangeFormatting`, reverted if it edits outside
  the range. A timeout or thrown error aborts with `format failed after N range(s)`, keeping earlier splices. One undo
  step per run. Notify: `formatted N range(s) with <fmt>[; M skipped (<reason>)]`, WARN iff N = 0 < M. Code targets
  are the changed lines; markdown targets widen to the paragraph or list item (treesitter `markdown` parser) — fences,
  headings, front matter and blank lines bound them, fenced/indented code and front matter are never formatted, a pure
  deletion rewraps the block containing it, list markers (`*`, `2)`, numbers) keep their original form
- New: [lua/rb/hunks.lua](lua/rb/hunks.lua) — `changed_ranges(buf)`: `git show HEAD:<path>` (root via
  `vim.fs.root(buf, ".git")`, 2 s timeout) vs buffer lines, `vim.diff` histogram; merged ascending current-side ranges
  trimmed of blank edges, all-blank ranges dropped; pure deletions returned separately.
  `markdown_targets(buf, ranges, deletions)`: per-line treesitter lookup → enclosing `list_item` or leaf block;
  code/front-matter lines skipped. `crosses_literal(buf, ranges)`: treesitter check for a string / comment / heredoc
  (markdown: fence / front matter) crossing a range edge
- New: [lua/rb/commands.lua](lua/rb/commands.lua) — `:Rb` user command (`nargs = "+"`, `range`, `bang`) dispatching to
  subcommands via `M.register(name, { impl, complete, range })`; unknown subcommand → ERROR notify listing known ones
- Modify: [lua/plugins/markdown.lua](lua/plugins/markdown.lua) — delete the conform block
- Modify: [lua/config/keymaps.lua](lua/config/keymaps.lua) — `<leader>cf` (n) runs `:Rb format` (changed hunks), (x) formats the selection; no `uf`/`uF` toggles
- Modify: [init.lua](init.lua) — `require("rb.commands")` after options; `require("config.lsp")` after lazy
- [lua/config/lsp.lua](lua/config/lsp.lua) LspAttach also maps `gd` → `vim.lsp.buf.definition` (buffer-local)

Parsers (`PARSERS`): LazyVim's 23 (`bash c diff html javascript jsdoc json lua luadoc luap markdown markdown_inline
printf python query regex toml tsx typescript vim vimdoc xml yaml`) + `c_sharp cpp fish gitcommit git_rebase`.
`c_sharp` is not installed today; adding it is the user's ask.

blink opts (today's effective config, made explicit):

| Key | Value | Note |
|---|---|---|
| `keymap` | `{ preset = "super-tab", ["<C-y>"] = { "select_and_accept" } }` | `<C-y>` came from the LazyVim extra |
| `appearance.nerd_font_variant` | `"mono"` | |
| `completion.accept.auto_brackets.enabled` | `true` | Current; see DQ |
| `completion.menu.draw.treesitter` | `{ "lsp" }` | |
| `completion.menu.auto_show` | `fn(ctx)`: `true` iff `ctx.trigger.initial_kind == "trigger_character"` or `#ctx.get_keyword() >= 3` | replaces `MIN_PREFIX` gate |
| `completion.menu.auto_show_delay_ms` | `fn(ctx)`: `0` for trigger characters, else `250` | replaces timer; see DQ |
| `completion.documentation` | `{ auto_show = true, auto_show_delay_ms = 200 }` | |
| `completion.ghost_text.enabled` | `true` | Current (`vim.g.ai_cmp`); see DQ |
| `snippets.preset` | `"default"` (`vim.snippet`) | |
| `sources.default` | `{ "lsp", "path", "snippets", "buffer" }`; `per_filetype.lua = { inherit_defaults = true, "lazydev" }` | lazydev provider `score_offset = 100` |
| `cmdline` | `enabled`, preset `cmdline` minus `<Left>`/`<Right>`, `preselect = false`, menu auto-show iff `getcmdtype() == ":"`, ghost text | |

**Notes**
- The user's blink `config` replaced LazyVim's, so LazyVim's snippet-expand and `<Tab>` rewrites never ran; the table
  reflects that. `sources.compat` disappears with LazyVim.
- `lua_ls` formatting is the conform fallback only when no formatter applies.

**Tests** — `headless: H1` · `headless: parsers` (`nvim --headless +'lua require("nvim-treesitter").install(<PARSERS>):wait(300000)' +qa`) · `headless: H2` · `headless: H4 (nvim-treesitter, vim.lsp, vim.treesitter, blink.cmp, conform)` · `headless: H5 (<leader>cf)` · `headless: :Rb exists (vim.api.nvim_get_commands({}).Rb ~= nil)` · `manual`

#### Sign-off

- [x] User has run the `brew install` line; `tree-sitter --version` ≥ 0.26.1
- [x] All `PARSERS` installed (`:checkhealth nvim-treesitter` lists them, no ERROR)
- [x] `.lua`, `.md`, `.cs` buffers: `vim.treesitter.highlighter.active[buf]` non-nil; treesitter folds active
- [x] Opening a file under `nvim/lua/` attaches `lua_ls` (`:checkhealth vim.lsp`); `vim.uv`/`Snacks` resolve
- [x] `grn`/`gra`/`grr`/`gri`/`K` work in Lua (0.11 defaults) plus buffer-local `gd` → definition
- [x] Save never formats (any ft). `:Rb format` / `<leader>cf` (n) format only lines changed vs HEAD (staged, unstaged, unsaved; whole buffer if untracked; "no changed hunks" if clean; each target formats in isolation and lines outside targets never change; a fragment that doesn't parse is skipped with a reason; markdown hunks widen to their paragraph or list item, never into fences, headings or front matter, and blank-only edits format nothing; one `u` undoes the run); `:Rb format!` formats the buffer; `:'<,'>Rb format` and `<leader>cf` in visual format the selection; the notify names the formatter
- [x] blink: super-tab accepts; menu waits for ≥ 3 keyword chars and a pause; `.` / `:` trigger immediately; `<C-Space>` forces
- [x] Markdown links still render raw (`[text](url)`) with nvim-treesitter's queries on the rtp
- [x] H2 clean
- [x] User sign-off

### Diff 3: Snacks picker, explorer, zen + curated keymaps

**Files**
- New: [lua/rb/root.lua](lua/rb/root.lua) — `M.git(buf)` = `vim.fs.root(buf or 0, ".git") or vim.fn.getcwd()`
  (`.git` files match too, so worktrees and submodules resolve)
- Modify: [lua/plugins/snacks.lua](lua/plugins/snacks.lua) — absorb `picker.lua` config (dropdown layout; files
  `hidden`, `follow`, `exclude = { ".git", ".vscode" }`; explorer list `<c-j>`/`<c-k>` = `false`); `explorer.enabled`;
  `zen` = `{ toggles = { dim = false, git_signs = false }, show = { statusline = false }, win = { width = 120, backdrop = { transparent = false, blend = 99 } } }` (opaque, Normal-coloured; `blend` weights Normal against black, `100` disables the backdrop)
  plus `on_open` setting `number`/`relativenumber`/`signcolumn`/`cursorline`/`foldcolumn` off (zen-mode parity);
  curated keys table (above); `<leader>uz` zen, `<leader>wm`/`<leader>uZ` zoom move here from keymaps
- New: [lua/plugins/whichkey.lua](lua/plugins/whichkey.lua) — `event = "VeryLazy"`, preset `classic`; groups:
  `<leader>a` ai/claude, `b` buffer, `c` code, `f` file, `g` git, `gh` hunks, `q` quit, `s` search, `u` ui,
  `w` window, `x` lists
- Modify: [lua/plugins/markdown.lua](lua/plugins/markdown.lua) — delete the zen-mode block
- Delete: `lua/plugins/picker.lua`

**Notes**
- Zen parity with zen-mode.nvim: width 120, no backdrop dimming, gitsigns hidden, statusline hidden, number/sign
  columns off. Snacks zen has no `ruler`/`showcmd` toggles; `laststatus = 3` + `show.statusline = false` covers the
  statusline.
- No cwd-scoped variants; `R` falls back to cwd outside a repo.

**Tests** — `headless: H2` · `headless: H5 (<leader><space>, <leader>/, <leader>e, <leader>sR, <leader>gs, <leader>uz)` · `headless: H4 (snacks, which-key)` · `manual`

#### Sign-off

- [x] `picker.lua` gone; no `getcwd()` scoping in any keymap
- [x] From a file in a subdirectory of a repo with cwd elsewhere, `<leader><space>` / `<leader>/` / `<leader>e` root at the repo
- [x] Dotfiles (`.claude/`, `.github/`) listed; `.git/` and `.gitignore`d paths hidden; `docs/` symlink followed
- [x] Explorer: `<C-j>`/`<C-k>` leave the explorer via smart-splits
- [x] `<leader>uz` shows a 120-col centered window with no dimming, no signs, no numbers; toggling restores layout
- [x] which-key popup shows every group label; no "+prefix" without a label
- [x] User sign-off

### Diff 4: UI, markdown, Claude, navigation ports

**Files**
- Rewrite: [lua/plugins/lualine.lua](lua/plugins/lualine.lua) — static opts: theme `catppuccin-nvim` (follows the active flavour; `catppuccin` does not resolve), `globalstatus`;
  `a` mode; `b` `{ "branch", fmt = compress_branch }`; `c` root name (basename of `rb.root.git()`, dot/hyphen
  abbreviated iff > 8 chars, `󱉭 ` prefix), diagnostics, filetype icon, `{ "filename", path = 1 }`; `x` diff from
  `vim.b.gitsigns_status_dict`; `y` progress + location; `z` empty. `compress_branch` and `abbreviate_dot_hyphen`
  carried verbatim; fix the stale `/Users/ryan/src` header path
- Modify: [lua/plugins/colorscheme.lua](lua/plugins/colorscheme.lua) — drop `cmp`, `nvimtree`, `telescope`
  integrations (`auto_integrations` is on by default and detects installed plugins); keep `native_lsp` undercurls,
  the lualine override, and the latte cursor
- Modify: [lua/plugins/markdown.lua](lua/plugins/markdown.lua) — render-markdown spec unchanged; add `mini.icons`
  spec with `init` calling `mock_nvim_web_devicons()`
- Modify: [lua/plugins/claude.lua](lua/plugins/claude.lua) — port as-is; drop the `{ "<leader>a", nil }` entry (which-key
  owns the group); header: Claude runs in tmux, not the iTerm2 hotkey window
- Replace: [lua/plugins/navigation.lua](lua/plugins/navigation.lua) — copy verbatim from the main checkout working tree
  (`/opt/UnitySrc/repos/rybalt/nvim/lua/plugins/navigation.lua`, tmux-only, lazy on keys)

**Notes**
- Claude placeholder: a separate research thread may change the Claude integration. This diff ports
  `claudecode.nvim` unchanged; no further diff plans for it.

**Tests** — `headless: H2` · `headless: H4 (lazy)` · `headless: H5 (<leader>ab, <leader>a?, <C-h>)` · `manual`

#### Sign-off

- [x] `rg -n 'root_dir|LazyVim' nvim/lua -g '!example.lua' -g '!git.lua'` empty (Diffs 5–6 remove those two)
- [x] Statusline: long namespaced branch → `first/…/leaf`; root `com.unity.xr.hands` → `c.u.x.h`; `rybalt` unabbreviated
- [x] Mode chevron is the only element changing color on mode switch (lualine override intact) in mocha and latte
- [x] Icons render in picker, explorer, statusline, render-markdown
- [x] Claude: `/ide` from a tmux pane connects; `<leader>as` sends a selection; a proposed diff accepts with `<leader>aa`
- [x] `<C-h/j/k/l>` crosses nvim splits and tmux panes
- [x] User sign-off

### Diff 5: Git — gitsigns, diffview, gitbrowse

**Files**
- Rewrite: [lua/plugins/git.lua](lua/plugins/git.lua) — drop neogit, gitlinker, `buffer_repo_root()`; add explicit
  gitsigns spec; diffview keeps its VimResized relayout `config`

gitsigns (`event = { "BufReadPre", "BufNewFile" }`; LazyVim's `▎`/`` sign glyphs carried; buffer-local `on_attach`):

| Key | Mode | Action |
|---|---|---|
| `]h` / `[h` | n | `nav_hunk("next"/"prev")`; in `&diff` windows fall through to `]c`/`[c` |
| `]H` / `[H` | n | last / first hunk |
| `<leader>ghs` / `<leader>ghr` | n | stage / reset hunk (stage toggles: re-run on a staged hunk unstages) |
| `<leader>ghs` / `<leader>ghr` | x | `stage_hunk` / `reset_hunk` with `{ line("."), line("v") }` range |
| `<leader>ghS` / `<leader>ghR` | n | stage / reset buffer |
| `<leader>ghp` | n | `preview_hunk_inline` |
| `<leader>ghb` | n | `blame_line({ full = true })` |
| `ih` | o, x | select hunk |

diffview (`cmd` + keys; `-C<root>` with root = `rb.root.git()`):

| Key | Mode | Action |
|---|---|---|
| `<leader>gd` | n | `DiffviewOpen -C<root>` |
| `<leader>gf` | n | `DiffviewFileHistory %` |
| `<leader>gf` | x | `:'<,'>DiffviewFileHistory` (line-range history) |
| `<leader>gF` | n | `DiffviewFileHistory -C<root>` (repo history) |
| `<leader>gS` | n | `DiffviewFileHistory -C<root> --range=<base>..HEAD` |
| `<leader>gq` | n | `DiffviewClose` |

`<base>`: `vim.system({ vim.fn.expand("~/.claude/scripts/diffstack"), "base" }, { cwd = root, text = true }):wait()`;
`code == 0` → trimmed stdout, else `git merge-base HEAD origin/HEAD` (fall back to `origin/main` iff `origin/HEAD` is unset). The script resolves the repo and branch from its cwd, so `cwd`
must be the buffer's repo. Outside a repo: `vim.notify` WARN, no-op.

gitbrowse (`Snacks.gitbrowse`, n + x):

| Key | Action |
|---|---|
| `<leader>gB` | open in browser |
| `<leader>gY`, `<leader>gy` | copy URL to `+` with `what = "permalink"`, `notify = false` (`<leader>gy` keeps gitlinker muscle memory) |

**Notes**
- File history moves from `<leader>gh` to `<leader>gf`: today `<leader>gh` (diffview) collides with the gitsigns
  `<leader>gh*` prefix and fires only after `timeoutlen`.
- `undo_stage_hunk` is deprecated in the installed gitsigns; `stage_hunk` toggles instead.

**Tests** — `headless: H1` · `headless: H2` · `headless: H5 (<leader>gd, <leader>gf, <leader>gF, <leader>gS, <leader>gB, <leader>gY)` · `manual`

#### Sign-off

- [x] `lazy-lock.json` has no neogit, gitlinker, plenary entries
- [x] `]h`/`[h` move between hunks; `<leader>ghs` on a visual range stages only those lines (`git diff --cached`)
- [x] `<leader>gS` on this branch (after `diffstack init`) shows `accepted..HEAD`; on a branch with no ref it shows `$(git merge-base HEAD origin/HEAD)..HEAD`
- [x] `<leader>gd`, `<leader>gf`, `<leader>gF` open on the buffer's repo with cwd set elsewhere
- [x] `<leader>gY` on a visual range copies a commit-pinned GitHub URL with `#L<a>-L<b>`
- [x] Diffview layout flips at 160 columns on resize
- [x] User sign-off

### Diff 6: Cleanup, archive, lockfile

**Files**
- Delete: `lua/plugins/example.lua`, `lua/rb/homepage/`, `.neoconf.json`, `README.md`, `LICENSE`
- Modify: [lua/config/autocmds.lua](lua/config/autocmds.lua) — delete `require("rb.homepage").setup()`
- Move: `PORT-PLAN.org` → [../archive/nvim-PORT-PLAN.org](../archive/nvim-PORT-PLAN.org) (`git mv`)
- Modify: [../archive/README.md](../archive/README.md) — Contents entry: "`nvim-PORT-PLAN.org` — Emacs → LazyVim port
  plan; superseded by the self-owned config (`nvim/PLAN.md`). Archived 2026-12-<dd>."
- Modify: [../CLAUDE.md](../CLAUDE.md) — `nvim/` layout row: "Self-owned lazy.nvim config", read-first →
  `nvim/PLAN.md`; drop the gotcha about `nvim/README.md` being the stock LazyVim README (per README DQ)
- Modify: [lua/plugins/blink.lua](lua/plugins/blink.lua) — add `dependencies = { "rafamadriz/friendly-snippets" }` (kept row; Diff 2 dropped it with the LazyVim blink extra), pinned at the pre-rewrite commit `6cd7280`
- Modify: `lazy-lock.json` — regenerate via H1 after `"+Lazy! clean"`; entry set = spec set exactly

**Notes**
- `archive/` modules have no `deploy.yaml`; a single file needs none.

**Tests** — `headless: H1` · `headless: H2` · `headless: H3 (full-text: rg -n -i lazyvim nvim -g '!PLAN.md' empty)` · `headless: H4 (lazy, snacks, vim.lsp, nvim-treesitter, blink.cmp, conform)` · `manual`

#### Sign-off

- [x] Listed files gone; `PORT-PLAN.org` lives at `archive/nvim-PORT-PLAN.org` with history (`git log --follow`)
- [x] `archive/README.md` and root `CLAUDE.md` updated
- [x] `jq -r 'keys[]' nvim/lazy-lock.json` equals the plugin set in "Plugin disposition" (kept rows) + lazy.nvim
- [x] H1–H4 clean; `:Homepage` no longer exists
- [x] Manual: one full working session (markdown edit + Claude diff + git review) in Neovide with `NVIM_APPNAME=nvim-rewrite`
- [x] User sign-off

### Diff 7: Gutter base modes `manual`

**Files**
- Modify: [lua/plugins/git.lua](lua/plugins/git.lua) — split `stack_base()` into `diffstack_base(root)` (script only,
  `nil` on failure) and `branch_base(root)` (the `merge-base` fallback); `stack_base(root)` =
  `diffstack_base(root) or branch_base(root)` so `<leader>gS` is unchanged; add the mode cycle and `<leader>gm`
- Modify: [lua/plugins/lualine.lua](lua/plugins/lualine.lua) — base tag in `lualine_x` before `diff`

`<leader>gm` (n, global key in the gitsigns spec `keys`, not `on_attach`) cycles the gutter base for all buffers via
`require("gitsigns").change_base(rev, true)`:

| # | Mode | `rev` | Tag | Resolved |
|---|---|---|---|---|
| 1 | Working set (default) | `nil` (index) | none | — |
| 2 | Current commit | `"HEAD~1"` | `HEAD~1` | symbolic |
| 3 | Stack | `diffstack_base(root)` | `stack` | once, on switch |
| 4 | Branch vs main | `branch_base(root)` | `main` | once, on switch |

- `root` = the current buffer's repo (`vim.fs.root(0, ".git")`); outside a repo, WARN and no-op.
- A mode whose base doesn't resolve (no diffstack ref, no merge-base, root commit for `HEAD~1` via
  `git rev-parse --verify --quiet HEAD~1`) is skipped with an INFO notify naming it; the cycle continues to the next
  mode. If no non-default mode resolves, land on mode 1.
- On each switch, `vim.notify` the mode name and resolved short SHA (modes 3–4), title `Gutter base`.
- State: `vim.g.rb_gitbase_tag` (string or `nil`) holds the tag; lualine renders it with a `cond` so mode 1 shows
  nothing. Lualine's `diff` component reads gitsigns' status dict, so its counts follow the base without changes.

**Notes**
- gitsigns always diffs the buffer against the base, so modes 2–4 include uncommitted edits. A pure `rev..rev` view
  stays with `<leader>gS` / diffview.
- `stage_hunk` in modes 2–4 stages hunks computed against the non-index base; not guarded.
- Modes 3–4 store a SHA resolved in the current buffer's repo. If another attached buffer's repo can't resolve the rev, gitsigns aborts the global switch; the callback notifies ERROR and resets every buffer to mode 1.

**Tests** — `headless: H2` · `headless: H5 (<leader>gm, <leader>gS)` · `headless: cycle` (in this repo, open a
tracked file, call the `<leader>gm` rhs 4× and assert `vim.g.rb_gitbase_tag` walks `HEAD~1` → `stack` or skip →
`main` → `nil`) · `manual`

#### Sign-off

- [x] `<leader>gm` cycles 1→2→3→4→1 with a notify per switch; lualine tag matches
- [x] Mode 2 gutter on a file the last commit touched shows that commit's hunks
- [x] Mode 3 on a branch with a diffstack ref shows only the stack's hunks; without one it is skipped
- [x] Mode 4 shows the whole branch vs `merge-base HEAD origin/HEAD`
- [x] `<leader>gS` still behaves as in Diff 5
- [x] User sign-off

---

## Design questions

### DQ: Do blink's built-in `auto_show` / `auto_show_delay_ms` replace the hand-rolled debounce? `RESOLVED`

**Resolution:** Ship built-ins in Diff 2; port the debounce verbatim iff the menu pops mid-word during Diff 2 manual testing.

Built-ins cover the prefix gate exactly. The delay differs: blink measures `auto_show_delay_ms` from
`context.timestamp` (context creation), restarting the timer only when the cursor moves, so continuous typing past
250 ms from the first keystroke can show the menu mid-word. The hand-rolled version measures 250 ms from the *last*
keystroke. Plan: ship built-ins in Diff 2 and test manually (Diff 2 sign-off item). If the menu pops mid-word, port
the 80-line `TextChangedI` debounce verbatim (minus `sources.compat`), with `auto_show = false`.

### DQ: Format on save? `RESOLVED`

**Resolution:** (c): no format-on-save for any filetype; `:Rb format` / `<leader>cf` on demand. Applied in Diff 2.

Current behavior: stylua on save for Lua. Several config files use column-aligned `=` (`autocmds.lua`,
`options.lua`, `keymaps.lua`) that stylua collapses, which suggests they were never saved through it. Options: (a)
keep on-save and accept a one-time reformat in Diff 6; (b) set `vim.b.autoformat = false` for Lua and format on
demand, like markdown; (c) no format-on-save for any filetype; format on demand.

### DQ: Keep blink `ghost_text` and `auto_brackets`? `RESOLVED`

**Resolution:** Keep both (current behavior).

Both are on today via LazyVim (`vim.g.ai_cmp = true`, extra default). Both conflict mildly with the "predictable >
magic" rationale behind disabling mini.pairs. Diff 2 carries them; veto to turn off.

### DQ: Pin plugins at current lockfile commits or update during the rewrite? `RESOLVED`

**Resolution:** Pin during the rewrite (`Lazy! install`). Update afterward as a separate step, outside this stack.

H1 uses `Lazy! install` to avoid surprise bumps across six diffs. Alternative: one `Lazy! update` in Diff 6 after
behavior is signed off, as a separate commit.

### DQ: Add `gd` (definition) on top of 0.11 defaults? `RESOLVED`

**Resolution:** Add `gd` only. Applied in Diff 2.

0.11 has no `gd` LSP default; `<C-]>` jumps via `tagfunc`. LazyVim mapped `gd`/`gD`/`gy`. Plan adds none; one line in
`config/lsp.lua` if wanted.

### DQ: Fate of `README.md` and `LICENSE` (LazyVim starter leftovers) `RESOLVED`

**Resolution:** Delete both in Diff 6.

Options: delete both in Diff 6, or replace `README.md` with a three-line pointer to `PLAN.md`. `LICENSE` is the
starter's Apache-2.0 text.

### DQ: Claude Code integration beyond `claudecode.nvim` `RESOLVED`

**Resolution:** Keep `claudecode.nvim` as-is. Inline review threads become an AgentDiff nvim-frontend stack in the AgentDiff repo (see `/tmp/nvim-claude-research.md`).

A separate research thread may replace or extend the integration. Out of scope here; Diff 4 ports the current spec.

### DQ: `<leader>gS` fallback base when `origin/main` is wrong `RESOLVED`

**Resolution:** `git merge-base HEAD origin/HEAD`, falling back to `origin/main` iff `origin/HEAD` is unset. Applied in Diff 5.

Repos defaulting to `master` get a bad range. `origin/HEAD` (via `git symbolic-ref refs/remotes/origin/HEAD`) is
the general fallback; the plan uses `origin/main` per the requirement.
