local M = {}

local diff = (vim.text and vim.text.diff) or vim.diff

-- wait() returns nil when the process outlives the timeout but a child keeps its pipes open.
local function timed_out(r)
  return not r or r.code == 124 or (r.signal or 0) ~= 0
end

local function git(root, args)
  local cmd = { "git", "-C", root }
  vim.list_extend(cmd, args)
  return vim.system(cmd, { text = true }):wait(2000)
end

local function blank(s)
  return s:match("^%s*$") ~= nil
end

---Line ranges of `buf` that differ from HEAD (staged, unstaged, and unsaved edits).
---Returns nil, "untracked" when the file has no HEAD version (not in a repo, untracked, no commits).
---Ranges are trimmed of leading/trailing blank lines; all-blank ranges are dropped.
---@param buf integer
---@return {[1]: integer, [2]: integer}[]|nil ranges ascending, 1-based inclusive
---@return string? reason
---@return {line: integer, blank: boolean}[]? deletions pure deletions: lines were removed after `line` (0 = top);
---`blank` iff a removed line was blank
function M.changed_ranges(buf)
  local name = vim.api.nvim_buf_get_name(buf)
  if name == "" then
    return nil, "untracked"
  end
  local root = vim.fs.root(buf, ".git")
  if not root then
    return nil, "untracked"
  end
  root = vim.uv.fs_realpath(root) or root
  local path = vim.uv.fs_realpath(name) or name
  if not vim.startswith(path, root .. "/") then
    return nil, "untracked"
  end
  local rel = path:sub(#root + 2)

  local tracked = git(root, { "ls-files", "--error-unmatch", "--", rel })
  if timed_out(tracked) then
    return nil, "git timed out"
  end
  if tracked.code ~= 0 then
    return nil, "untracked"
  end
  local shown = git(root, { "show", "HEAD:" .. rel })
  if timed_out(shown) then
    return nil, "git timed out"
  end
  if shown.code ~= 0 then
    return nil, "untracked"
  end

  local lines = vim.api.nvim_buf_get_lines(buf, 0, -1, false)
  local current = table.concat(lines, "\n")
  if vim.bo[buf].eol then
    current = current .. "\n"
  end
  local base = vim.split(shown.stdout, "\n", { plain = true })
  local indices = diff(shown.stdout, current, { result_type = "indices", algorithm = "histogram" })
  local merged, deletions = {}, {}
  for _, h in ipairs(indices) do
    local start, count = h[3], h[4]
    if count > 0 then
      local last = merged[#merged]
      if last and start <= last[2] + 1 then
        last[2] = math.max(last[2], start + count - 1)
      else
        merged[#merged + 1] = { start, start + count - 1 }
      end
    else
      local removed_blank = false
      for l = h[1], h[1] + h[2] - 1 do
        removed_blank = removed_blank or blank(base[l] or "")
      end
      deletions[#deletions + 1] = { line = start, blank = removed_blank }
    end
  end
  local ranges = {}
  for _, r in ipairs(merged) do
    local lo, hi = r[1], r[2]
    while lo <= hi and blank(lines[lo] or "") do
      lo = lo + 1
    end
    while hi >= lo and blank(lines[hi] or "") do
      hi = hi - 1
    end
    if lo <= hi then
      ranges[#ranges + 1] = { lo, hi }
    end
  end
  return ranges, nil, deletions
end

local skip_types = {
  fenced_code_block = true,
  indented_code_block = true,
  minus_metadata = true,
  plus_metadata = true,
}

local leaf_types = {
  paragraph = true,
  atx_heading = true,
  setext_heading = true,
  pipe_table = true,
  html_block = true,
  thematic_break = true,
  link_reference_definition = true,
}

local function contains_code(node)
  for child in node:iter_children() do
    if skip_types[child:type()] or contains_code(child) then
      return true
    end
  end
  return false
end

---Markdown format targets for changed `ranges` and pure `deletions` (see `changed_ranges`), via the treesitter
---markdown parser. A changed line widens to its list item (iff the item holds no code block), else its leaf block
---(paragraph, heading, table, ...). Lines in fenced/indented code or front matter yield no target. A deletion maps to
---the block that contains its point; one that removed a blank line maps only when both neighbours share a block.
---@param buf integer
---@param ranges {[1]: integer, [2]: integer}[]
---@param deletions {line: integer, blank: boolean}[]
---@return {[1]: integer, [2]: integer}[]|nil targets ascending, disjoint, 1-based inclusive
---@return table<string, integer>|string skips ranges that yield no target, by reason; or the error when no parser
function M.markdown_targets(buf, ranges, deletions)
  local ok, parser = pcall(vim.treesitter.get_parser, buf, "markdown")
  if not ok or not parser then
    return nil, "no markdown treesitter parser"
  end
  local root = parser:parse()[1]:root()
  local lines = vim.api.nvim_buf_get_lines(buf, 0, -1, false)

  -- A block nested in a container ends at the container's indent / `>` on the next row; that row isn't part of it.
  local function span(node)
    local sr, _, er, ec = node:range()
    local hi = er + 1
    if ec == 0 or (lines[er + 1] or ""):sub(1, ec):match("^[%s>]*$") then
      hi = er
    end
    local lo = sr + 1
    hi = math.min(hi, #lines)
    while hi > lo and blank(lines[hi]) do
      hi = hi - 1
    end
    return { lo, hi }
  end

  -- Returns the target span for line `l`, "skip" when `l` sits in code or front matter, or nil.
  local function target(l)
    if l < 1 or l > #lines or blank(lines[l]) then
      return nil
    end
    local s = lines[l]
    local i = #s:match("^%s*") + 1
    while true do
      local j = s:match("^%s*>%s?()", i) or s:match("^%s*[*+-]%s+()", i) or s:match("^%s*%d+[.)]%s+()", i)
      if not j or j == i then
        break
      end
      i = j
    end
    local last = #s:match("^(.-)%s*$")
    local col = math.min(i - 1, last - 1)
    -- Cover the line's content, not one point: a block nested in a container starts where its predecessor ends.
    local node = root:named_descendant_for_range(l - 1, col, l - 1, last)
    local leaf, item
    while node do
      local t = node:type()
      if skip_types[t] then
        return "skip"
      end
      if not leaf and leaf_types[t] then
        leaf = node
      end
      if not item and t == "list_item" then
        item = node
      end
      node = node:parent()
    end
    if item and not contains_code(item) then
      return span(item)
    end
    return leaf and span(leaf) or nil
  end

  local function span_of(l)
    local t = target(l)
    return type(t) == "table" and t or nil
  end

  local found, skips = {}, {}
  for _, r in ipairs(ranges) do
    local any, skip = false, false
    for l = r[1], r[2] do
      local t = target(l)
      if t == "skip" then
        skip = true
      elseif t then
        any = true
        found[#found + 1] = t
      end
    end
    if not any then
      local why = skip and "fence/front matter" or "no markdown block"
      skips[why] = (skips[why] or 0) + 1
    end
  end
  for _, d in ipairs(deletions) do
    local above, below = span_of(d.line), span_of(d.line + 1)
    if above and below and above[1] == below[1] and above[2] == below[2] then
      found[#found + 1] = above
    elseif not d.blank and (above or below) then
      found[#found + 1] = above or below
    end
  end

  table.sort(found, function(a, b)
    return a[1] < b[1] or (a[1] == b[1] and a[2] > b[2])
  end)
  local out = {}
  for _, t in ipairs(found) do
    local last = out[#out]
    if last and t[1] <= last[2] then
      last[2] = math.max(last[2], t[2])
    else
      out[#out + 1] = { t[1], t[2] }
    end
  end
  return out, skips
end

---For each range, whether a literal node crosses one of its edges (overlaps the range and extends above or below it):
---a string, comment or heredoc; in markdown, fenced/indented code or front matter. Formatting such a fragment
---would close or reopen the literal. All false when the filetype has no parser.
---@param buf integer
---@param ranges {[1]: integer, [2]: integer}[]
---@return boolean[]
function M.crosses_literal(buf, ranges)
  local out = {}
  local ok, parser = pcall(vim.treesitter.get_parser, buf)
  local root = ok and parser and parser:parse()[1]:root()
  local md = root and parser:lang() == "markdown"
  local lines = vim.api.nvim_buf_get_lines(buf, 0, -1, false)
  local function literal(t)
    if md then
      return skip_types[t]
    end
    return t:find("string") or t:find("comment") or t:find("heredoc")
  end
  for i, r in ipairs(ranges) do
    local top, bot = r[1] - 1, r[2] - 1
    local function visit(node)
      local sr, _, er, ec = node:range()
      if er > sr and (ec == 0 or (lines[er + 1] or ""):sub(1, ec):match("^[%s>]*$")) then
        er = er - 1
      end
      if er < top or sr > bot then
        return false
      end
      if literal(node:type()) and (sr < top or er > bot) then
        return true
      end
      for child in node:iter_children() do
        if child:named() and visit(child) then
          return true
        end
      end
      return false
    end
    out[i] = root and visit(root) or false
  end
  return out
end

return M
