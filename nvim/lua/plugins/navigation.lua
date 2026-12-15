-- Seamless split navigation across nvim + tmux. Replaces vim-tmux-navigator.
-- smart-splits auto-detects tmux and hands off at the split edge, so C-hjkl
-- crosses between nvim splits and tmux panes. Outside tmux, C-hjkl stays
-- within nvim (Ghostty splits use the Cmd-D prefix instead).
return {
  {
    "mrjones2014/smart-splits.nvim",
    keys = {
      { "<C-h>", function() require("smart-splits").move_cursor_left() end,  desc = "Move to left split"  },
      { "<C-j>", function() require("smart-splits").move_cursor_down() end,  desc = "Move to below split" },
      { "<C-k>", function() require("smart-splits").move_cursor_up() end,    desc = "Move to above split" },
      { "<C-l>", function() require("smart-splits").move_cursor_right() end, desc = "Move to right split" },
    },
  },
}
