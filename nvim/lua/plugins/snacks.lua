local function root()
  return require("rb.root").git()
end

return {
  {
    "folke/snacks.nvim",
    lazy = false,
    priority = 1000,
    opts = {
      bigfile = { enabled = true },
      quickfile = { enabled = true },
      statuscolumn = { enabled = true },
      indent = {
        enabled = true,
        animate = { enabled = false },
      },
      scope = { enabled = true },
      explorer = { enabled = true },
      picker = {
        layout = { preset = "dropdown" },
        sources = {
          files = {
            hidden = true,
            follow = true,
            exclude = { ".git", ".vscode" },
          },
          explorer = {
            -- snacks maps <C-j>/<C-k> to list selection, shadowing the smart-splits window motions. j/k still move
            -- the tree.
            win = {
              list = {
                keys = {
                  ["<c-j>"] = false,
                  ["<c-k>"] = false,
                },
              },
            },
          },
        },
      },
      zen = {
        toggles = { dim = false, git_signs = false },
        show = { statusline = false },
        -- Opaque Normal-coloured backdrop hides other windows without dimming (zen-mode's backdrop = 1).
        -- blend weights Normal against black; 100 disables the backdrop entirely, hence 99.
        -- The zen window is a float; without winblend = 0 it inherits the global winblend and shows text beneath.
        win = { width = 120, backdrop = { transparent = false, blend = 99 }, wo = { winblend = 0 } },
        on_open = function(win)
          vim.wo[win.win].number = false
          vim.wo[win.win].relativenumber = false
          vim.wo[win.win].signcolumn = "no"
          vim.wo[win.win].cursorline = false
          vim.wo[win.win].foldcolumn = "0"
        end,
        -- zoom merges the whole zen config; without this it inherits the on_open above.
        zoom = { on_open = function() end },
      },
    },
    keys = {
      {
        "<leader><space>",
        function()
          Snacks.picker.files({ cwd = root() })
        end,
        desc = "Find Files",
      },
      {
        "<leader>ff",
        function()
          Snacks.picker.files({ cwd = root() })
        end,
        desc = "Find Files",
      },
      {
        "<leader>/",
        function()
          Snacks.picker.grep({ cwd = root() })
        end,
        desc = "Grep",
      },
      {
        "<leader>sg",
        function()
          Snacks.picker.grep({ cwd = root() })
        end,
        desc = "Grep",
      },
      {
        "<leader>sw",
        function()
          Snacks.picker.grep_word({ cwd = root() })
        end,
        desc = "Visual selection or word",
        mode = { "n", "x" },
      },
      {
        "<leader>,",
        function()
          Snacks.picker.buffers()
        end,
        desc = "Buffers",
      },
      {
        "<leader>fr",
        function()
          Snacks.picker.recent()
        end,
        desc = "Recent",
      },
      {
        "<leader>fc",
        function()
          Snacks.picker.files({ cwd = vim.fn.stdpath("config") })
        end,
        desc = "Find Config File",
      },
      {
        "<leader>e",
        function()
          Snacks.explorer({ cwd = root() })
        end,
        desc = "Explorer",
      },
      {
        "<leader>sb",
        function()
          Snacks.picker.lines()
        end,
        desc = "Buffer Lines",
      },
      {
        "<leader>sd",
        function()
          Snacks.picker.diagnostics()
        end,
        desc = "Diagnostics",
      },
      {
        "<leader>sD",
        function()
          Snacks.picker.diagnostics_buffer()
        end,
        desc = "Buffer Diagnostics",
      },
      {
        "<leader>sh",
        function()
          Snacks.picker.help()
        end,
        desc = "Help Pages",
      },
      {
        "<leader>sk",
        function()
          Snacks.picker.keymaps()
        end,
        desc = "Keymaps",
      },
      {
        "<leader>ss",
        function()
          Snacks.picker.lsp_symbols()
        end,
        desc = "LSP Symbols",
      },
      {
        "<leader>sq",
        function()
          Snacks.picker.qflist()
        end,
        desc = "Quickfix List",
      },
      {
        "<leader>sR",
        function()
          Snacks.picker.resume()
        end,
        desc = "Resume",
      },
      {
        "<leader>gs",
        function()
          Snacks.picker.git_status({ cwd = root() })
        end,
        desc = "Git Status",
      },
      {
        "<leader>uz",
        function()
          Snacks.toggle.zen():toggle()
        end,
        desc = "Toggle Zen Mode",
      },
      {
        "<leader>wm",
        function()
          Snacks.toggle.zoom():toggle()
        end,
        desc = "Toggle Zoom",
      },
      {
        "<leader>uZ",
        function()
          Snacks.toggle.zoom():toggle()
        end,
        desc = "Toggle Zoom",
      },
    },
  },
}
