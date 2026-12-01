# C# debug instrumentation

Copy-ready templates. Replace `[ zztrace ]` with your chosen distinctive tag.

## 1. Tagged log — reuse the existing sink

C# rarely needs a shim; use the platform logger and prefix the tag. In Unity that's
`Debug.Log` (routes to the player log / Android logcat under tag `Unity`). In .NET it's your
`ILogger`, `Console.Error`, or `Trace`. Centralize so the tag is one edit:

```csharp
static class Zz
{
    public static void Trace(string message) => UnityEngine.Debug.Log($"[ zztrace ] {message}");
}
```

Keep the tag literal and distinctive so `rg zztrace` over the captured log is exhaustive. Use
interpolation for the fields — it's the natural "just enough" one-liner:

```csharp
Zz.Trace($"OnSessionCreate session=0x{session:x} state={state}");
```

## 2. Scope-exit logging (`IDisposable`)

The C# analogue of C++ RAII — `using` guarantees the exit log on every path, including
exceptions and early returns.

```csharp
readonly struct ZzScope : System.IDisposable
{
    readonly string m_Name;
    public ZzScope(string name) { m_Name = name; Zz.Trace($"enter {m_Name}"); }
    public void Dispose() => Zz.Trace($"exit  {m_Name}");
}

// usage:
void HandleResume()
{
    using var _ = new ZzScope(nameof(HandleResume));
    if (!ready) return;   // exit log still fires
    // ...
}
```

Add a `Stopwatch` field for elapsed time when timing matters.

## 3. Throttle a hot path to transitions

```csharp
// fields on the owning object:
int m_LastResult = int.MinValue;
bool m_LastActive;

// in the hot method:
bool nowActive = result == 0 && isActive;
if (result != m_LastResult || nowActive != m_LastActive)
{
    Zz.Trace($"locate result={result} active={nowActive}");
    m_LastResult = result;
    m_LastActive = nowActive;
}
```

## 4. Rendering

- **Handles / opaque ids / pointers → hex**: `$"0x{handle:x}"` (or `:X` for uppercase). Matches
  debuggers and the native side of the same value.
- **Counts / times / indices → decimal**: plain interpolation.
- **Enums → names**: interpolating an enum already yields its name (`$"{state}"` →
  `Focused`); prefer that to `(int)state`. Use `nameof(...)` for method/scope names.

## 5. Capture

Unity on Android — same stream as the native side, one filter:

```bash
adb logcat -c && adb logcat -v time | rg --line-buffered zztrace
```

Editor: the Console, or tail `Editor.log` / `Player.log` through `rg zztrace`. .NET console:
`rg --line-buffered zztrace` on the process output.

## Hygiene

Mark blocks `// <TICKET> probe`, keep them on a droppable commit. Managed C# edits are picked
up on the next domain reload / build — no separate native rebuild — but if the same
investigation also touches a native plugin, that side needs its own rebuild (see
[unity.md](unity.md)).
