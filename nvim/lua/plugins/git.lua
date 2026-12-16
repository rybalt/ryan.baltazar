local function root_or_warn()
  local root = vim.fs.root(0, ".git")
  if not root then
    vim.notify("Not in a git repo", vim.log.levels.WARN)
  end
  return root
end

local function git_out(root, args)
  local res = vim.system(vim.list_extend({ "git", "-C", root }, args), { text = true }):wait()
  if res.code ~= 0 then
    return nil
  end
  return vim.trim(res.stdout)
end

-- The diffstack script resolves repo and branch from its cwd, so cwd must be the buffer's repo.
local function diffstack_base(root)
  local script = vim.fn.expand("~/.claude/scripts/diffstack")
  if vim.fn.executable(script) ~= 1 then
    return nil
  end
  local res = vim.system({ script, "base" }, { cwd = root, text = true }):wait()
  if res.code == 0 then
    return vim.trim(res.stdout)
  end
end

local function branch_base(root)
  local head = git_out(root, { "symbolic-ref", "--quiet", "refs/remotes/origin/HEAD" })
  return git_out(root, { "merge-base", "HEAD", head and "origin/HEAD" or "origin/main" })
end

local function stack_base(root)
  return diffstack_base(root) or branch_base(root)
end

local gutter_modes = {
  { name = "Working set" },
  {
    name = "Current commit",
    tag = "HEAD~1",
    resolve = function(root)
      return git_out(root, { "rev-parse", "--verify", "--quiet", "HEAD~1" }) and "HEAD~1"
    end,
  },
  { name = "Stack", tag = "stack", resolve = diffstack_base },
  { name = "Branch vs main", tag = "main", resolve = branch_base },
}

local function cycle_gutter_base()
  local root = root_or_warn()
  if not root then
    return
  end
  local cur = 1
  for i, m in ipairs(gutter_modes) do
    if m.tag == vim.g.rb_gitbase_tag then
      cur = i
    end
  end
  for k = 1, #gutter_modes do
    local m = gutter_modes[(cur + k - 1) % #gutter_modes + 1]
    local rev = m.resolve and m.resolve(root)
    if not m.resolve or (rev and rev ~= "") then
      require("gitsigns").change_base(rev, true, function(err)
        vim.schedule(function()
          if err then
            vim.notify(m.name .. ": " .. err, vim.log.levels.ERROR, { title = "Gutter base" })
            require("gitsigns").change_base(nil, true)
            vim.g.rb_gitbase_tag = nil
          else
            vim.g.rb_gitbase_tag = m.tag
            local sha = m.resolve
                and rev ~= "HEAD~1"
                and (" " .. (git_out(root, { "rev-parse", "--short", rev }) or rev))
              or ""
            vim.notify(m.name .. sha, vim.log.levels.INFO, { title = "Gutter base" })
          end
          pcall(require("lualine").refresh)
          vim.cmd.redrawstatus()
        end)
      end)
      return
    end
    vim.notify(m.name .. " skipped: no base resolved", vim.log.levels.INFO, { title = "Gutter base" })
  end
end

local function stack_history()
  local root = root_or_warn()
  if not root then
    return
  end
  local base = stack_base(root)
  if not base or base == "" then
    vim.notify("No diffstack base or merge-base found", vim.log.levels.WARN)
    return
  end
  vim.cmd("DiffviewFileHistory -C" .. vim.fn.fnameescape(root) .. " --range=" .. base .. "..HEAD")
end

local function browse_keys(lhs, desc, opts)
  return {
    lhs,
    function()
      Snacks.gitbrowse(opts)
    end,
    mode = { "n", "x" },
    desc = desc,
  }
end

local function copy_url(url)
  vim.fn.setreg("+", url)
  vim.notify("Copied " .. url, vim.log.levels.INFO, { title = "Git Browse" })
end

local copy_opts = { what = "permalink", notify = false, open = copy_url }

return {
  {
    "lewis6991/gitsigns.nvim",
    event = { "BufReadPre", "BufNewFile" },
    keys = {
      { "<leader>gm", cycle_gutter_base, desc = "Cycle gutter base" },
    },
    opts = {
      signs = {
        add = { text = "▎" },
        change = { text = "▎" },
        delete = { text = "" },
        topdelete = { text = "" },
        changedelete = { text = "▎" },
        untracked = { text = "▎" },
      },
      signs_staged = {
        add = { text = "▎" },
        change = { text = "▎" },
        delete = { text = "" },
        topdelete = { text = "" },
        changedelete = { text = "▎" },
      },
      on_attach = function(buffer)
        local gs = require("gitsigns")

        local function map(mode, l, r, desc)
          vim.keymap.set(mode, l, r, { buffer = buffer, desc = desc, silent = true })
        end

        -- stylua: ignore start
        map("n", "]h", function()
          if vim.wo.diff then
            vim.cmd.normal({ "]c", bang = true })
          else
            gs.nav_hunk("next")
          end
        end, "Next Hunk")
        map("n", "[h", function()
          if vim.wo.diff then
            vim.cmd.normal({ "[c", bang = true })
          else
            gs.nav_hunk("prev")
          end
        end, "Prev Hunk")
        map("n", "]H", function() gs.nav_hunk("last") end, "Last Hunk")
        map("n", "[H", function() gs.nav_hunk("first") end, "First Hunk")
        map("n", "<leader>ghs", function() gs.stage_hunk() end, "Stage Hunk")
        map("n", "<leader>ghr", function() gs.reset_hunk() end, "Reset Hunk")
        map("x", "<leader>ghs", function() gs.stage_hunk({ vim.fn.line("."), vim.fn.line("v") }) end, "Stage Hunk")
        map("x", "<leader>ghr", function() gs.reset_hunk({ vim.fn.line("."), vim.fn.line("v") }) end, "Reset Hunk")
        map("n", "<leader>ghS", gs.stage_buffer, "Stage Buffer")
        map("n", "<leader>ghR", gs.reset_buffer, "Reset Buffer")
        map("n", "<leader>ghp", gs.preview_hunk_inline, "Preview Hunk Inline")
        map("n", "<leader>ghb", function() gs.blame_line({ full = true }) end, "Blame Line")
        map({ "o", "x" }, "ih", ":<C-U>Gitsigns select_hunk<CR>", "GitSigns Select Hunk")
        -- stylua: ignore end
      end,
    },
  },

  {
    "sindrets/diffview.nvim",
    cmd = { "DiffviewOpen", "DiffviewClose", "DiffviewFileHistory" },
    keys = {
      {
        "<leader>gd",
        function()
          local root = root_or_warn()
          if root then
            vim.cmd("DiffviewOpen -C" .. vim.fn.fnameescape(root))
          end
        end,
        desc = "Diffview (buffer's repo)",
      },
      {
        "<leader>gf",
        function()
          local root = root_or_warn()
          if root then
            vim.cmd("DiffviewFileHistory -C" .. vim.fn.fnameescape(root) .. " %")
          end
        end,
        desc = "File history",
      },
      {
        "<leader>gf",
        function()
          -- '< and '> only update on leaving visual mode, so read the live selection instead.
          local a, b = vim.fn.line("v"), vim.fn.line(".")
          vim.api.nvim_feedkeys(vim.keycode("<Esc>"), "nx", false)
          local root = root_or_warn()
          if root then
            vim.cmd(("%d,%dDiffviewFileHistory -C%s"):format(math.min(a, b), math.max(a, b), vim.fn.fnameescape(root)))
          end
        end,
        mode = "x",
        desc = "Line-range history",
      },
      {
        "<leader>gF",
        function()
          local root = root_or_warn()
          if root then
            vim.cmd("DiffviewFileHistory -C" .. vim.fn.fnameescape(root))
          end
        end,
        desc = "Repo history",
      },
      { "<leader>gS", stack_history, desc = "Diffstack history (accepted..HEAD)" },
      { "<leader>gq", "<cmd>DiffviewClose<cr>", desc = "Diffview close" },
    },
    opts = {},
    config = function(_, opts)
      -- Re-configure diffview on VimResized so layout adapts to terminal width
      local function configure_diffview()
        local layout = vim.o.columns >= 160 and "diff2_horizontal" or "diff2_vertical"
        require("diffview").setup(vim.tbl_deep_extend("force", opts, {
          view = {
            default = { layout = layout },
            file_history = { layout = layout },
          },
        }))
      end
      configure_diffview()
      vim.api.nvim_create_autocmd("VimResized", { callback = configure_diffview })
    end,
  },

  {
    "folke/snacks.nvim",
    keys = {
      browse_keys("<leader>gB", "Git browse (open)"),
      browse_keys("<leader>gY", "Git browse (copy URL)", copy_opts),
      browse_keys("<leader>gy", "Git browse (copy URL)", copy_opts),
    },
  },
}
