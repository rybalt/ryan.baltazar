# Unity debug instrumentation (native ↔ managed ↔ app)

Unity bugs often live in the seam between a native plugin, the managed runtime, and the app.
The win is one timeline that spans all three. See [cpp.md](cpp.md) for the native shim/RAII and
[csharp.md](csharp.md) for the managed side; this file is about **layering** and **capture**.

## Know which layer owns which signal

Instrument at the layer that holds the *truth*, and add relays at the layers above so the
single timeline shows where a signal is lost:

- **Native plugin** (C/C++): the raw runtime state — the actual API call, its result code, the
  real handle, the true state transition. Upper layers only see a projection of this.
- **Managed runtime** (C#): *derived* events the engine synthesizes from native (e.g. a
  "ready"/"stopping" notification relayed from a raw state change). Good for "did the managed
  callback fire and in what order," but it can't show a native value the runtime didn't
  surface.
- **App / scene** (MonoBehaviour): the application lifecycle and your own code's view.

If the top layer "saw nothing," the break is below it — the layered timeline localizes it.

## App-lifecycle logger (no scene wiring)

Android background/resume and focus changes surface as `MonoBehaviour.OnApplicationPause(bool)`
and `OnApplicationFocus(bool)`. Self-bootstrap so it works in every scene with zero wiring:

```csharp
using UnityEngine;

public class ZzAppLifecycleTrace : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Bootstrap()
    {
        var go = new GameObject(nameof(ZzAppLifecycleTrace));
        go.AddComponent<ZzAppLifecycleTrace>();
        DontDestroyOnLoad(go);
    }

    void OnApplicationPause(bool paused)  => Debug.Log($"[ zztrace ] OnApplicationPause paused={paused} t={Time.realtimeSinceStartup:F2}");
    void OnApplicationFocus(bool focused) => Debug.Log($"[ zztrace ] OnApplicationFocus focused={focused} t={Time.realtimeSinceStartup:F2}");
    void OnApplicationQuit()              => Debug.Log($"[ zztrace ] OnApplicationQuit t={Time.realtimeSinceStartup:F2}");
}
```

- The file name must match the class name for Unity to bind the MonoBehaviour.
- Put it in the project's `Assets/` (or a sample project's) — Unity generates the `.meta` on
  import; never hand-author `.meta` files.
- A timestamp (`Time.realtimeSinceStartup`) makes it easy to line up against native events.

## Capture

Managed `Debug.Log` (tag `Unity`) and the native shim (your `__android_log_print` tag) land in
the same logcat stream, so one filter catches both — provided every line carries your tag:

```bash
adb logcat -c && adb logcat -v time | rg --line-buffered zztrace
```

Use the `adb` bundled with the editor if it's not on PATH:
`<UnityEditor>/PlaybackEngines/AndroidPlayer/SDK/platform-tools/adb`.

## The native-rebuild caveat (easy to forget)

Editing a native plugin's `.cpp` changes **nothing** until the plugin is rebuilt and the new
binary redeployed into the package's `Runtime/<platform>/` folder — then the app rebuilt.
Managed C# and the MonoBehaviour above just need a domain reload / normal build. When an
investigation spans both, sequence it: rebuild native (e.g. `bash bee build`) → build/deploy
the app. A stale `.so` silently serving old logs is a classic time-sink.

## Layering checklist for a lifecycle bug

1. Native: log the raw API calls + results + handles at the source (hex handles, `to_string`
   names). Use `ZZ_SCOPE` on the functions with multiple exits.
2. Native: retag/enhance any existing engine log that already prints the raw transition so it
   carries your tag too (don't add a redundant line if one exists — reuse it).
3. Managed: log the derived events/callbacks the engine relays, in order.
4. App: the MonoBehaviour lifecycle logger above.
5. One `rg <tag>` over one capture = the whole cross-layer sequence.
