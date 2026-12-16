-- Port the fish prompt's path & branch shortening policies to lualine.
-- See fish/conf.d/rb-prompt.fish for the originals.
--
--   1. Workspace root name (lualine_c): collapse each `.`/`-`-separated
--      segment to its first char when the name is > ROOT_ABBREVIATE_THRESHOLD
--      chars long.
--         com.unity.xr.hands  → c.u.x.h
--         clever-hawking-6bb  → c-h-6
--         rybalt              → rybalt   (under threshold, untouched)
--
--   2. Branch name (lualine_b): middle-ellipsize when 3+ slash segments.
--      The leaf is sacred.
--         rybalt/hand-extensibility/050-foo  → rybalt/…/050-foo
--         feature/login                      → feature/login
--
-- Both helpers are pure, allocation-light, and safe to run every redraw.
local ROOT_ABBREVIATE_THRESHOLD = 8

local function abbreviate_dot_hyphen(name)
  -- Capture the first char of each `.`/`-`-separated run, replace
  -- the run with just that char. `%-` escapes the literal hyphen
  -- inside the Lua char class.
  return (name:gsub("([^.%-])[^.%-]+", "%1"))
end

local function compress_branch(branch)
  if branch == nil or branch == "" then
    return branch
  end
  local first, last, count = nil, nil, 0
  for part in branch:gmatch("[^/]+") do
    count = count + 1
    if count == 1 then
      first = part
    end
    last = part
  end
  if count < 3 then
    return branch
  end
  return first .. "/…/" .. last
end

local function root_name()
  local name = vim.fs.basename(require("rb.root").git())
  if #name > ROOT_ABBREVIATE_THRESHOLD then
    name = abbreviate_dot_hyphen(name)
  end
  return "󱉭 " .. name
end

local function git_diff()
  local d = vim.b.gitsigns_status_dict
  if not d then
    return nil
  end
  return { added = d.added, modified = d.changed, removed = d.removed }
end

return {
  {
    "nvim-lualine/lualine.nvim",
    opts = {
      options = {
        -- `catppuccin-nvim` builds from the active flavour (tracks `background` via auto-dark-mode);
        -- plain `catppuccin` doesn't exist and falls back to `auto` with a WARN.
        theme = "catppuccin-nvim",
        globalstatus = true,
      },
      sections = {
        lualine_a = { "mode" },
        lualine_b = { { "branch", fmt = compress_branch } },
        lualine_c = {
          root_name,
          "diagnostics",
          { "filetype", icon_only = true, separator = "", padding = { left = 1, right = 0 } },
          { "filename", path = 1 },
        },
        lualine_x = {
          {
            function()
              return "󰊢 " .. vim.g.rb_gitbase_tag
            end,
            cond = function()
              return vim.g.rb_gitbase_tag ~= nil
            end,
          },
          { "diff", source = git_diff },
        },
        lualine_y = { "progress", "location" },
        lualine_z = {},
      },
    },
  },
}
