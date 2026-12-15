local PARSERS = {
  "bash", "c", "diff", "html", "javascript", "jsdoc", "json", "lua", "luadoc", "luap", "markdown",
  "markdown_inline", "printf", "python", "query", "regex", "toml", "tsx", "typescript", "vim", "vimdoc",
  "xml", "yaml",
  "c_sharp", "cpp", "fish", "gitcommit", "git_rebase",
}

return {
  {
    "nvim-treesitter/nvim-treesitter",
    branch = "main",
    lazy = false,
    build = ":TSUpdate",
    config = function()
      require("nvim-treesitter").install(PARSERS)

      vim.api.nvim_create_autocmd("FileType", {
        group = vim.api.nvim_create_augroup("rb_treesitter", { clear = true }),
        callback = function(ev)
          if not pcall(vim.treesitter.start, ev.buf) then
            return
          end
          local lang = vim.treesitter.language.get_lang(ev.match) or ev.match
          local ok_i, indents = pcall(vim.treesitter.query.get, lang, "indents")
          if ok_i and indents then
            vim.bo[ev.buf].indentexpr = "v:lua.require'nvim-treesitter'.indentexpr()"
          end
          local ok_f, folds = pcall(vim.treesitter.query.get, lang, "folds")
          if ok_f and folds then
            vim.wo[0][0].foldmethod = "expr"
            vim.wo[0][0].foldexpr = "v:lua.vim.treesitter.foldexpr()"
          end
        end,
      })
    end,
  },
}
