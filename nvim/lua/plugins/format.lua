-- Indent stripped from the fragment being formatted (and the buffer's shiftwidth); formatter args adapt to it.
local fragment = { indent = "", sw = 0 }

local function blank(s)
  return s:match("^%s*$") ~= nil
end

local function common_indent(lines)
  local prefix
  for _, l in ipairs(lines) do
    if not blank(l) then
      local ws = l:match("^%s*")
      if not prefix then
        prefix = ws
      else
        local k = 0
        while k < #prefix and k < #ws and prefix:byte(k + 1) == ws:byte(k + 1) do
          k = k + 1
        end
        prefix = prefix:sub(1, k)
      end
    end
  end
  return prefix or ""
end

local function trim_blank_edges(lines)
  local lo, hi = 1, #lines
  while lo <= hi and blank(lines[lo]) do
    lo = lo + 1
  end
  while hi >= lo and blank(lines[hi]) do
    hi = hi - 1
  end
  return vim.list_slice(lines, lo, hi)
end

local function item_markers(lines, top_only)
  local out = {}
  for i, l in ipairs(lines) do
    local ws, m = l:match("^(%s*)([*+-])%s")
    if not m then
      ws, m = l:match("^(%s*)(%d+[.)])%s")
    end
    if m and not (top_only and ws ~= "") then
      out[#out + 1] = { i = i, ws = ws, m = m }
    end
  end
  return out
end

-- prettier picks `-` and `.` for isolated list items and may renumber them; a different marker would split the
-- item from its list. Restore each original marker, paired in order (top-level only iff the item counts differ).
local function restore_markers(input, output)
  local orig, new = item_markers(input), item_markers(output)
  if #orig ~= #new then
    orig, new = item_markers(input, true), item_markers(output, true)
  end
  for k, o in ipairs(new) do
    local m = orig[k] and orig[k].m
    if m and (m:match("^%d") ~= nil) == (o.m:match("^%d") ~= nil) then
      output[o.i] = o.ws .. m .. output[o.i]:sub(#o.ws + #o.m + 1)
    end
  end
end

local function stylua_config(dir)
  local cfg = vim.fs.find({ "stylua.toml", ".stylua.toml" }, { upward = true, path = dir })[1]
  local f = cfg and io.open(cfg)
  local text = f and f:read("a") or ""
  if f then
    f:close()
  end
  return {
    width = tonumber(text:match("column_width%s*=%s*(%d+)")) or 120,
    indent_width = tonumber(text:match("indent_width%s*=%s*(%d+)")),
    indent_type = text:match("indent_type%s*="),
  }
end

local function stylua_args(_, ctx)
  local indent = fragment.indent
  if indent == "" then
    return {}
  end
  local cfg = stylua_config(ctx.dirname)
  local _, tabs = indent:gsub("\t", "")
  local args = { "--column-width", tostring(cfg.width - tabs * (cfg.indent_width or 4) - (#indent - tabs)) }
  if not cfg.indent_type then
    vim.list_extend(args, { "--indent-type", tabs > 0 and "Tabs" or "Spaces" })
  end
  if not cfg.indent_width and tabs == 0 then
    vim.list_extend(args, { "--indent-width", tostring(fragment.sw) })
  end
  return args
end

local function syntax_error(msg)
  return msg:find("error parsing", 1, true)
    or msg:find("SyntaxError", 1, true)
    or msg:find("^<standard input>:%d+:%d+:")
end

return {
  {
    "stevearc/conform.nvim",
    cmd = "ConformInfo",
    init = function()
      require("rb.commands").register("format", {
        range = true,
        impl = function(_, opts)
          local conform = require("conform")
          local hunks = require("rb.hunks")
          local buf = vim.api.nvim_get_current_buf()
          local formatters, lsp_fallback = conform.list_formatters_to_run(buf)
          local ft = vim.bo[buf].filetype
          if #formatters == 0 and not lsp_fallback then
            vim.notify("no formatter for filetype '" .. ft .. "'", vim.log.levels.WARN)
            return
          end
          local names = vim.tbl_map(function(f)
            return f.name
          end, formatters)
          local used = #names > 0 and table.concat(names, ", ") or "LSP"

          local function fail(err)
            vim.notify("format failed (" .. used .. "): " .. err, vim.log.levels.ERROR)
          end

          local function whole()
            conform.format({ bufnr = buf, async = false }, function(err, did_edit)
              if err then
                fail(err)
              else
                vim.notify(did_edit and ("formatted with " .. used) or ("already formatted (" .. used .. ")"))
              end
            end)
          end

          if opts.bang then
            whole()
            return
          end

          local skips, reasons = {}, {}
          local function skip(reason, count)
            count = count or 1
            if count > 0 then
              if not skips[reason] then
                reasons[#reasons + 1] = reason
              end
              skips[reason] = (skips[reason] or 0) + count
            end
          end

          local targets
          if opts.range > 0 then
            targets = { { opts.line1, opts.line2 } }
          else
            local ranges, reason, deletions = hunks.changed_ranges(buf)
            if not ranges then
              if reason == "untracked" then
                whole()
              else
                vim.notify("format failed: " .. tostring(reason), vim.log.levels.ERROR)
              end
              return
            end
            targets = ranges
            if ft == "markdown" then
              local md_skips
              targets, md_skips = hunks.markdown_targets(buf, ranges, deletions)
              if not targets then
                fail(md_skips)
                return
              end
              for _, why in ipairs({ "fence/front matter", "no markdown block" }) do
                skip(why, md_skips[why] or 0)
              end
            end
            if #targets == 0 and #reasons == 0 then
              vim.notify("no changed hunks")
              return
            end
          end
          local crossing = hunks.crosses_literal(buf, targets)

          -- Each target is formatted as an isolated fragment and spliced back over exactly its lines, so lines
          -- outside the targets can't change. conform.format({ range }) can't guarantee that: it applies a
          -- range_args formatter's output unrestricted and extends the range over paired diffs (runner.lua:271).
          local range_lsp = #names == 0
            and #vim.lsp.get_clients({ bufnr = buf, method = "textDocument/rangeFormatting" }) > 0
          local tick = vim.b[buf].changedtick
          local function join()
            if vim.b[buf].changedtick ~= tick then
              pcall(vim.cmd.undojoin)
            end
          end
          local n = 0
          for i = #targets, 1, -1 do
            local lo, hi = targets[i][1], targets[i][2]
            local old = vim.api.nvim_buf_get_lines(buf, lo - 1, hi, false)
            while #old > 0 and blank(old[#old]) do
              table.remove(old)
              hi = hi - 1
            end
            while #old > 0 and blank(old[1]) do
              table.remove(old, 1)
              lo = lo + 1
            end
            if #old == 0 then
              skip("blank")
            elseif crossing[i] then
              skip(ft == "markdown" and "fence/front matter" or "string/comment")
            elseif #names == 0 and not range_lsp then
              skip("no range formatter")
            elseif #names == 0 then
              local before = vim.api.nvim_buf_get_lines(buf, 0, -1, false)
              local t0 = vim.b[buf].changedtick
              join()
              vim.lsp.buf.format({
                bufnr = buf,
                async = false,
                range = { start = { lo, 0 }, ["end"] = { hi, #old[#old] } },
              })
              if vim.b[buf].changedtick == t0 then
                n = n + 1
              else
                local after = vim.api.nvim_buf_get_lines(buf, 0, -1, false)
                local tail = #before - hi
                local inside = #after >= lo - 1 + tail
                for k = 1, lo - 1 do
                  inside = inside and after[k] == before[k]
                end
                for k = 0, tail - 1 do
                  inside = inside and after[#after - k] == before[#before - k]
                end
                if inside then
                  n = n + 1
                else
                  pcall(vim.cmd.undojoin)
                  vim.api.nvim_buf_set_lines(buf, 0, -1, false, before)
                  skip("lsp edit outside range")
                end
              end
            else
              local indent = common_indent(old)
              local input = vim.tbl_map(function(l)
                return vim.startswith(l, indent) and l:sub(#indent + 1) or ""
              end, old)
              fragment = { indent = indent, sw = vim.api.nvim_buf_call(buf, vim.fn.shiftwidth) }
              local ok, err, out =
                pcall(conform.format_lines, names, input, { bufnr = buf, async = false, timeout_ms = 3000 })
              fragment = { indent = "", sw = 0 }
              if not ok then
                vim.notify(("format failed after %d range(s): %s"):format(n, err), vim.log.levels.ERROR)
                return
              elseif err and err.code == require("conform.errors").ERROR_CODE.RUNTIME then
                local msg = err.message:gsub("^Formatter '[^']*' error: ", "")
                skip(syntax_error(msg) and "parse error" or ("formatter error: " .. vim.split(msg, "\n")[1]))
              elseif err then
                vim.notify(("format failed after %d range(s): %s"):format(n, err.message), vim.log.levels.ERROR)
                return
              else
                out = trim_blank_edges(out or input)
                if ft == "markdown" then
                  restore_markers(input, out)
                end
                out = vim.tbl_map(function(l)
                  return l == "" and l or indent .. l
                end, out)
                if #out > 0 and not vim.deep_equal(out, old) then
                  join()
                  vim.api.nvim_buf_set_lines(buf, lo - 1, hi, false, out)
                end
                n = n + 1
              end
            end
          end

          local m = 0
          for _, reason in ipairs(reasons) do
            m = m + skips[reason]
          end
          local msg = ("formatted %d range(s) with %s"):format(n, used)
          if m > 0 then
            msg = ("%s; %d skipped (%s)"):format(msg, m, table.concat(reasons, ", "))
          end
          vim.notify(msg, (n == 0 and m > 0) and vim.log.levels.WARN or vim.log.levels.INFO)
        end,
      })
      vim.o.formatexpr = "v:lua.require'conform'.formatexpr()"
    end,
    opts = {
      default_format_opts = { lsp_format = "fallback", timeout_ms = 3000 },
      formatters_by_ft = {
        lua = { "stylua" },
        markdown = { "prettier" },
        sh = { "shfmt" },
        fish = { "fish_indent" },
      },
      formatters = {
        -- Hard-wrap prose at 120 so markdown buffers can run with wrap=false (see config/autocmds.lua).
        prettier = {
          prepend_args = function()
            return { "--print-width", tostring(120 - vim.fn.strdisplaywidth(fragment.indent)), "--prose-wrap", "always" }
          end,
        },
        stylua = {
          prepend_args = stylua_args,
        },
      },
    },
  },
}
