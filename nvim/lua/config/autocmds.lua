-- Autocmds are automatically loaded on the VeryLazy event
-- Default autocmds that are always set: https://github.com/LazyVim/LazyVim/blob/main/lua/lazyvim/config/autocmds.lua

-- Keep [text](url) links in raw syntax. The upstream markdown_inline
-- highlights query conceals link brackets and destinations and exposes no
-- option for it, so drop just those conceal directives from the query
-- (tracks upstream instead of vendoring a copy). A buffer whose highlighter
-- already started holds the old query, so restart it.
local function unconceal_markdown_links(buf)
  if not vim.g.rb_md_links_unconcealed then
    local sources = {}
    for _, file in ipairs(vim.treesitter.query.get_files("markdown_inline", "highlights")) do
      sources[#sources + 1] = table.concat(vim.fn.readfile(file), "\n")
    end
    local text = table.concat(sources, "\n"):gsub('(%] @markup%.link)%s*%(#set! conceal ""%)', "%1")
    vim.treesitter.query.set("markdown_inline", "highlights", text)
    vim.g.rb_md_links_unconcealed = true
  end
  if vim.treesitter.highlighter.active[buf] then
    vim.treesitter.stop(buf)
    vim.treesitter.start(buf)
  end
end

-- Prose prettification for markdown/text buffers (replaces rb-prose-mode
-- from Emacs: visual-line-mode + disabled line numbers).
-- Font swap (iA Writer Quattro for prose) is a separate follow-up.
vim.api.nvim_create_autocmd("FileType", {
  pattern = { "markdown", "text" },
  callback = function(ev)
    local is_md = ev.match == "markdown"
    -- markdown: wrap OFF. render-markdown.nvim draws table borders as
    -- virtual text per screen-line; soft-wrapped rows get no border and
    -- shatter the grid. Prose is instead hard-wrapped at 120 in the source
    -- by conform/prettier (see plugins/markdown.lua). Wide tables overflow
    -- right -> horizontal scroll.
    -- text: keep soft-wrap (no table rendering, no source formatter).
    vim.opt_local.wrap            = not is_md
    vim.opt_local.linebreak       = not is_md
    vim.opt_local.breakindent     = not is_md
    vim.opt_local.number          = false
    vim.opt_local.relativenumber  = false
    if is_md then
      vim.opt_local.sidescroll    = 1 -- scroll 1 col at a time, not half-screen
      vim.opt_local.sidescrolloff = 8 -- keep 8 cols of context past the cursor
      -- No format-on-save: prettier reflows whole files and pollutes diffs in
      -- repo-owned markdown (e.g. CHANGELOGs). Run it on demand with <leader>cf.
      vim.b[ev.buf].autoformat = false
      unconceal_markdown_links(ev.buf)
    end
  end,
})

-- Note on heading sizes: Neovim (and Neovide) don't support per-highlight
-- font sizes, so org-style H1>H2>H3 scaling isn't achievable. Differentiation
-- is via bold weight, icons, and per-level colors/backgrounds (see
-- lua/plugins/markdown.lua render-markdown opts).

-- Register custom rb.* modules.
require("rb.homepage").setup()
