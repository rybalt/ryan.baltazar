local M = {}

local subcommands = {}

function M.register(name, spec)
  subcommands[name] = spec
end

local function names()
  local out = vim.tbl_keys(subcommands)
  table.sort(out)
  return out
end

vim.api.nvim_create_user_command("Rb", function(opts)
  local args = opts.fargs
  local name = table.remove(args, 1)
  -- Accept `:Rb format!` as well as Ex's own `:Rb! format`.
  local stripped = name:match("^(.-)!$")
  if stripped then
    name, opts.bang = stripped, true
  end
  local sub = subcommands[name]
  if not sub then
    vim.notify(
      ("Rb: unknown subcommand '%s' (known: %s)"):format(name, table.concat(names(), ", ")),
      vim.log.levels.ERROR
    )
    return
  end
  if opts.range > 0 and not sub.range then
    vim.notify(("Rb %s: no range support"):format(name), vim.log.levels.ERROR)
    return
  end
  sub.impl(args, opts)
end, {
  nargs = "+",
  range = true,
  bang = true,
  desc = "Rybalt commands",
  complete = function(arglead, cmdline)
    local rest = cmdline:match("Rb!?%s+(.*)$") or ""
    local name, tail = rest:match("^(%S+)%s+(.*)$")
    if name and subcommands[name] then
      local complete = subcommands[name].complete
      return complete and complete(arglead, tail) or {}
    end
    return vim.tbl_filter(function(n)
      return vim.startswith(n, arglead)
    end, names())
  end,
})

return M
