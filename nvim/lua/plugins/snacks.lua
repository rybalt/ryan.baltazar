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
    },
  },
}
