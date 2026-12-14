local function augroup(name)
  return vim.api.nvim_create_augroup("rb_" .. name, { clear = true })
end

vim.api.nvim_create_autocmd({ "FocusGained", "TermClose", "TermLeave" }, {
  group = augroup("checktime"),
  callback = function()
    if vim.o.buftype ~= "nofile" then
      vim.cmd("checktime")
    end
  end,
})

vim.api.nvim_create_autocmd("TextYankPost", {
  group = augroup("highlight_yank"),
  callback = function()
    vim.hl.on_yank()
  end,
})

vim.api.nvim_create_autocmd("VimResized", {
  group = augroup("resize_splits"),
  callback = function()
    local current_tab = vim.fn.tabpagenr()
    vim.cmd("tabdo wincmd =")
    vim.cmd("tabnext " .. current_tab)
  end,
})

vim.api.nvim_create_autocmd("BufReadPost", {
  group = augroup("last_loc"),
  callback = function(event)
    local buf = event.buf
    if vim.bo[buf].filetype == "gitcommit" or vim.b[buf].rb_last_loc then
      return
    end
    vim.b[buf].rb_last_loc = true
    local mark = vim.api.nvim_buf_get_mark(buf, '"')
    local lcount = vim.api.nvim_buf_line_count(buf)
    if mark[1] > 0 and mark[1] <= lcount then
      pcall(vim.api.nvim_win_set_cursor, 0, mark)
    end
  end,
})

vim.api.nvim_create_autocmd("FileType", {
  group = augroup("close_with_q"),
  pattern = { "help", "qf", "checkhealth", "gitsigns-blame", "startuptime", "man" },
  callback = function(event)
    vim.bo[event.buf].buflisted = false
    vim.schedule(function()
      vim.keymap.set("n", "q", function()
        vim.cmd("close")
        pcall(vim.api.nvim_buf_delete, event.buf, { force = true })
      end, {
        buffer = event.buf,
        silent = true,
        desc = "Quit buffer",
      })
    end)
  end,
})

vim.api.nvim_create_autocmd("FileType", {
  group = augroup("man_unlisted"),
  pattern = "man",
  callback = function(event)
    vim.bo[event.buf].buflisted = false
  end,
})

vim.api.nvim_create_autocmd("FileType", {
  group = augroup("wrap_spell"),
  pattern = { "text", "gitcommit", "markdown" },
  callback = function(event)
    vim.opt_local.spell = true
    if event.match ~= "markdown" then
      vim.opt_local.wrap = true
    end
  end,
})

vim.api.nvim_create_autocmd("FileType", {
  group = augroup("json_conceal"),
  pattern = { "json", "jsonc", "json5" },
  callback = function()
    vim.opt_local.conceallevel = 0
  end,
})

vim.api.nvim_create_autocmd("BufWritePre", {
  group = augroup("auto_create_dir"),
  callback = function(event)
    if event.match:match("^%w%w+:[\\/][\\/]") then
      return
    end
    local file = vim.uv.fs_realpath(event.match) or event.match
    vim.fn.mkdir(vim.fn.fnamemodify(file, ":p:h"), "p")
  end,
})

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
