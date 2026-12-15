local M = {}

---@param buf? integer
---@return string
function M.git(buf)
  return vim.fs.root(buf or 0, ".git") or vim.fn.getcwd()
end

return M
