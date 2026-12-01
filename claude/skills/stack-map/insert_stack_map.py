#!/usr/bin/env python3
"""Insert or replace a `## Stack Map` section in a PR body.

The script reads a PR body from stdin (or a file), inserts/replaces the
Stack Map section, and writes the new body to stdout (or a file). The
current PR is annotated with a right-arrow emoji.

Behavior:
- If the body already contains a `## Stack Map` section, replace it
  (everything from `## Stack Map` up to the next `#`-level heading or EOF).
- Otherwise, insert it after the `# Purpose of this PR` heading's content
  (immediately before the next `#`-level heading), so the Stack Map sits
  between Purpose and the next section.
- Line-ending convention (\\n vs \\r\\n) of the input is preserved.

Usage:
  insert_stack_map.py \\
    --urls URL1 URL2 URL3 \\
    --current URL2 \\
    [--in PATH] [--out PATH]

If --in/--out are omitted, stdin/stdout are used.
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path


def build_stack_map(urls: list[str], current: str) -> str:
    lines = ["## Stack Map"]
    for url in urls:
        arrow = "➡️ " if url == current else ""
        lines.append(f"* {arrow}{url}")
    return "\n".join(lines) + "\n"


def splice(body: str, stack_map: str) -> str:
    crlf = "\r\n" in body
    if crlf:
        body = body.replace("\r\n", "\n")

    existing = re.search(r"(?m)^## Stack Map\b", body)
    if existing:
        start = existing.start()
        rest = body[existing.end():]
        m = re.search(r"(?m)^#[^\n]*$", rest)
        if m:
            end = existing.end() + m.start()
            new_body = body[:start] + stack_map + "\n" + body[end:]
        else:
            new_body = body[:start] + stack_map
    else:
        purpose = re.search(r"(?m)^# Purpose of this PR\b", body)
        if not purpose:
            raise SystemExit(
                "No `# Purpose of this PR` heading found; cannot place Stack Map."
            )
        after_purpose = body[purpose.end():]
        m = re.search(r"(?m)^#[^\n]*$", after_purpose)
        if not m:
            new_body = body.rstrip() + "\n\n" + stack_map
        else:
            insert_at = purpose.end() + m.start()
            new_body = body[:insert_at] + stack_map + "\n" + body[insert_at:]

    if crlf:
        new_body = new_body.replace("\n", "\r\n")
    return new_body


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--urls",
        nargs="+",
        required=True,
        help="Full PR URLs in stack order (ancestor first).",
    )
    p.add_argument(
        "--current",
        required=True,
        help="The PR URL to annotate with the arrow emoji. Must appear in --urls.",
    )
    p.add_argument("--in", dest="in_path", help="Input file (default: stdin).")
    p.add_argument("--out", dest="out_path", help="Output file (default: stdout).")
    args = p.parse_args()

    if args.current not in args.urls:
        raise SystemExit(f"--current {args.current!r} must appear in --urls")

    body = Path(args.in_path).read_text() if args.in_path else sys.stdin.read()
    stack_map = build_stack_map(args.urls, args.current)
    new_body = splice(body, stack_map)
    if args.out_path:
        Path(args.out_path).write_text(new_body)
    else:
        sys.stdout.write(new_body)


if __name__ == "__main__":
    main()
