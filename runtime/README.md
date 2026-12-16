# Ludic Runtime SDKs

Drop-in, zero-dependency runtime bridges that connect live games to `ludic.tuning.json`, **Ludic Studio**, and `ludic playtest-ingest`.

| Engine | Files | Setup |
| :--- | :--- | :--- |
| **Web (Canvas / ESM / Phaser / Three)** | [`web/ludic-runtime.js`](web/ludic-runtime.js), [`web/ludic-sfx.js`](web/ludic-sfx.js) | Import `createLudicRuntime`, call `mountOverlay()`, pass `bridgeUrl: "http://127.0.0.1:4173"` when running `ludic studio`. |
| **Godot 4** | [`godot/LudicBridge.gd`](godot/LudicBridge.gd) | Add `LudicBridge.gd` as an Autoload singleton; place `ludic.tuning.json` at `res://ludic.tuning.json`. |
| **Unity** | [`unity/LudicBridge.cs`](unity/LudicBridge.cs) | Attach `LudicBridge` to a bootstrap `GameObject`; place `ludic.tuning.json` in `Assets/StreamingAssets/`. |

## Telemetry Events Recognized by `ludic playtest-ingest`

- `session_start`, `attempt_start`, `first_action`, `hesitation`
- `attempt_fail` (optional `cause`, `x`, `y`, `zone`), `attempt_win`, `retry_start`
- `blind_ab_vote` (`chosen_variant`, `preferred_slot`, `notes`)
- `exit_survey` (`confusedBy`, `wouldReplay`, `notes`)
