---
name: debug-instrumentation
description: >-
  Use when adding TEMPORARY debug/trace logging to diagnose a bug — instrumenting a
  lifecycle, state machine, callback order, or data flow to see what actually happens at
  runtime, especially across a native↔managed boundary or several layers (native lib,
  engine/runtime, app). Trigger on "add logging", "trace X", "instrument the
  lifecycle/session/init/resume path", "log what happens on <event>", "why isn't <callback>
  firing", "figure out the order of <events>", or when a bug hunt needs runtime visibility
  that static reading can't give. Applies to C/C++, C#, and Unity (native plugins + managed
  + MonoBehaviour). Encodes probe-logging discipline: one grep-able tag across every layer,
  tracing at the source, warnings-as-errors-safe native shims, RAII/IDisposable scope
  logging, throttling hot paths, hex-vs-decimal rendering, and a capture command. Do NOT use
  this for designing production/structured/leveled logging — that is a different discipline.
---

# Debug Instrumentation

Temporary logging you add to *watch* a running system and reconstruct what happened — then
delete. The goal is a single, filterable timeline of the events that matter, placed close
enough to the source that it can't lie to you. This is not production logging: optimize for
"I can see the sequence in one `rg`," not for durability, levels, or performance.

## When this applies

Use it whenever you're reaching for logs to answer a *runtime* question: what order did
these callbacks fire in, did this branch run, what was this handle/state at this moment, why
did the higher layer see nothing. Especially valuable when the signal crosses a boundary
(native → managed → app) and each layer only sees a lossy projection of the truth.

Skip it for: production/structured/leveled logging design, or a single throwaway `print` you'll
delete in the same minute. If a value can be read statically with confidence, read it — don't
instrument. Instrumentation is for behavior static analysis can't reach: ordering, timing,
runtime state, whether-a-thing-ran.

## The spine (principles, and why)

1. **One grep-able tag on every line, everywhere.** Prefix every probe line — across all
   files, languages, and sinks — with one distinctive token so a single `rg <tag>` yields the
   whole timeline with nothing else. Pick a token that is not a substring of common words or
   symbols (a name, a bracketed nonce like `[ zztrace ]` — avoid `LOG`, `DBG`, `trace`). The
   payoff is that native, managed, and app logs interleave into one readable stream from one
   filter. Centralize the tag (a macro/const/shim) so changing it is one edit.

2. **Trace at the source, and log every layer.** Log as close to the event as you can reach.
   Upper layers see *derived* signals — an engine's "session ready" event is a lossy
   projection of the runtime's raw state transition; a managed callback is a relay of a native
   one. If the bug is "the top layer saw nothing," the answer is usually a layer below. Place a
   probe at each layer the signal passes through so the single timeline shows where it breaks.

3. **Render for the eye.** Opaque handles/pointers/ids → **hex** (compact, matches debuggers
   and memory tools). Values with real numeric meaning (counts, times, durations, indices) →
   **decimal**. Prefer enum/state **names** over raw ints wherever a `to_string`/`nameof`
   exists — `state VISIBLE->FOCUSED` beats `state 5->6`.

4. **Just enough info.** One line per event, carrying only what disambiguates: an id or two, a
   state name, a result code, the handle. No struct dumps. A wall of fields is as unreadable as
   no logs; you can always add a field on the next build once you know what you're chasing.

5. **Throttle hot paths.** A per-frame or per-packet log drowns the signal. Log only on
   **state change** (stash the last value, compare) or on a fixed interval. The interesting
   thing is the transition, not the 10,000 steady-state repeats.

6. **Reuse the facility that's already there.** Before adding a logging mechanism, look for the
   one the codebase already uses (an engine `Log::Write`, a `Debug.Log`, an existing trace
   macro) — it already routes to the right sink and formatter. Only build a shim when there
   genuinely isn't one (see the C/C++ recipe).

7. **Capture command travels with the probe.** Whenever you hand off instrumentation, give the
   exact command to see it: clear the buffer, then filter live. E.g.
   `adb logcat -c && adb logcat -v time | rg --line-buffered <tag>`. A probe nobody can read is
   wasted.

8. **Probe hygiene — it's throwaway, treat it so.** Mark probe blocks with a short comment
   naming the investigation (e.g. `// <TICKET> probe`) so they're trivially greppable for
   removal. Keep them on a separate commit / stick you can drop wholesale, not folded into a
   landing diff. Reverting must be one `git` operation, not archaeology.

## Two techniques worth reaching for

- **Scope-exit logging (RAII / `IDisposable`).** A trace object that logs on construction *and*
  destruction gives you enter/exit — and thus early returns, exceptions, and elapsed time —
  for free. This is the single highest-leverage pattern for "did we leave this function, and
  how." See the language recipes.
- **State-change latch for hot paths.** A tiny `last`-value member turns a per-frame firehose
  into a clean list of transitions (principle 5). Also in the recipes.

## How to apply (workflow)

1. **Frame the question** in terms of a runtime sequence ("what order do A/B/C fire, and with
   what state"). That tells you which layers and which call sites to probe.
2. **Choose the tag** (principle 1) and **find the existing facility** per layer (principle 6);
   note where a shim is needed.
3. **Place probes at the source and at each layer boundary** the signal crosses — lifecycle
   entry/exit, the branch you suspect, the exact call whose result you doubt. Prefer scope-exit
   logging for functions with multiple returns.
4. **Apply rendering + throttling** (3, 5) and keep each line lean (4).
5. **Build/deploy, then hand over the capture command** (7). If a native layer is involved,
   remember it needs a rebuild/redeploy step the managed layer doesn't.
6. **Read the timeline, then iterate** — add/trim fields on the next build. When done, **rip it
   out** in one operation (8).

## Language recipes

Read the one(s) you need — each has copy-ready templates for the shim, scope-tracer, throttle,
and rendering in that language.

- **C / C++** (warnings-as-errors-safe variadic shim, `ScopedTrace` RAII + macro, linking a
  platform log lib): [references/cpp.md](references/cpp.md)
- **C#** (`Debug.Log` tag conventions, `IDisposable` scope tracer, hex/throttle): [references/csharp.md](references/csharp.md)
- **Unity** (native-plugin ↔ managed ↔ app layering, MonoBehaviour app-lifecycle logger,
  adb/logcat capture, native-rebuild caveat): [references/unity.md](references/unity.md)
