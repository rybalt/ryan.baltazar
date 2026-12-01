# C / C++ debug instrumentation

Copy-ready templates. Replace `ZZTRACE` / `[ zztrace ]` with your chosen distinctive tag.

## 1. Warnings-as-errors-safe log shim

Codebases built with `-Werror` (common in engine/native plugins) turn naive logging into
compile failures. This shim survives that and centralizes the tag in one place.

```cpp
#if defined(__ANDROID__)
#include <android/log.h>
#endif
#include <stdarg.h>
#include <stdio.h>

// One place to change the tag/prefix. Prepends the tag so a single `rg` catches every line.
static void ZzTrace(const char* fmt, ...)
{
#if defined(__ANDROID__)
    char message[512];
    va_list args;
    va_start(args, fmt);
    vsnprintf(message, sizeof(message), fmt, args);   // safe: bounded
    va_end(args);
    __android_log_print(ANDROID_LOG_INFO, "ZZTRACE", "[ zztrace ] %s", message);
#else
    (void)fmt;                                         // no-op off-target, args still "used"
#endif
}
```

Why each choice matters under `-Werror`:

- **The off-target branch still consumes `fmt`** (`(void)fmt;`). If a caller computes a value
  *only* to log it, and the log compiles to nothing, that value becomes an unused variable →
  hard error. A variadic function call keeps every argument "used" on every platform even when
  the body ignores them. (A `#define ZZTRACE(...) ((void)0)` macro does NOT — it drops the
  args unevaluated. Prefer the function.)
- **No `__attribute__((format(printf,...)))`.** Without it the compiler won't run `-Wformat`
  checks on your (possibly non-literal) format strings and fail the build. Trade-off: you lose
  format checking — so keep format strings literal and eyeball them. If you want the checking,
  add the attribute *and* keep every format string a literal.
- **`vsnprintf` (bounded)**, never `vsprintf`.

### Linking the platform log lib

`__android_log_*` needs `liblog`. In a Bee build, add the link flag on the Android toolchain:

```csharp
if (toolchain is AndroidNdkToolchain)
    np.DynamicLinkerSettingsForAndroid().Add(s => s.WithCustomFlags_workaround("-llog"));
```

(CMake: `target_link_libraries(<tgt> log)`. ndk-build: `LOCAL_LDLIBS += -llog`.) Desktop/other
platforms: swap the `#if` branch for `fprintf(stderr, ...)` or the engine's own sink.

## 2. Scope-exit logging (RAII) — enter/exit/elapsed for free

The highest-leverage pattern for "did we leave this function, and how" — fires the exit log on
*every* path, including early returns and exceptions.

```cpp
struct ZzScope
{
    const char* m_Name;
    explicit ZzScope(const char* name) : m_Name(name) { ZzTrace("enter %s", m_Name); }
    ~ZzScope() { ZzTrace("exit  %s", m_Name); }
};

#define ZZ_CONCAT_(a, b) a##b
#define ZZ_CONCAT(a, b)  ZZ_CONCAT_(a, b)
#define ZZ_SCOPE(name)   ZzScope ZZ_CONCAT(zzScope_, __LINE__)(name)

// usage:
void HandleResume() {
    ZZ_SCOPE("HandleResume");
    if (!ready) return;   // exit log still fires
    // ...
}
```

Add elapsed time when timing matters: store a start timestamp in the ctor, log the delta in
the dtor.

## 3. Throttle a hot path to transitions

Log only when the value changes; the transition is the signal, not the 10,000 repeats.

```cpp
static XrResult s_LastResult = (XrResult)~0;   // sentinel that can't equal a real value
static bool    s_LastActive  = false;
bool nowActive = Succeeded(result) && locations.isActive;
if (result != s_LastResult || nowActive != s_LastActive) {
    ZzTrace("locate result=%d active=%d", (int)result, nowActive ? 1 : 0);
    s_LastResult = result;
    s_LastActive = nowActive;
}
```

For per-instance hot paths, make the `last*` values members instead of file-scope statics.

## 4. Rendering

```cpp
ZzTrace("session=0x%llx result=%s", (unsigned long long)session, to_string(result)); // handle hex, result name
ZzTrace("frame=%lld count=%u", (long long)frameIndex, (unsigned)count);               // real numbers decimal
```

- **Handles/pointers/ids → hex** (`0x%llx`, cast to `unsigned long long`). Matches debuggers.
- **Counts / times / indices → decimal.**
- **Enum → name** if a `to_string(...)` exists (many OpenXR/Vulkan-style codebases generate
  these via reflection macros); else log the int and note it.

## 5. Capture

Give the reader the exact command (clear buffer, filter live):

```bash
adb logcat -c && adb logcat -v time | rg --line-buffered zztrace
```

Desktop: run the binary and `rg --line-buffered zztrace` its stdout/stderr, or filter the log
file.

## Hygiene

Mark each block `// <TICKET> probe`, keep them on a droppable commit, and remember: **native
edits need a rebuild + redeploy** before they take effect — a source edit alone changes
nothing until the plugin/binary is rebuilt.
