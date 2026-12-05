# PLATFORM_ROUTING.md — Runtime and Launch Contract

This is authoritative for platform routing. **Do not replace a runtime without an explicit product decision.**

| Placement | Apple output/runtime | Android output/runtime | Android specifics |
|---|---|---|---|
| `image` | image-anchored `.usdz` / Quick Look | hosted scene GLB + tracking image / **experimental native WebXR** | user gesture; feature detection; no Scene Viewer image tracking |
| `floor` | horizontal-plane `.usdz` / Quick Look | hosted composed `.glb` / **WebXR hit-test (ADR-040)**; Scene Viewer fallback | user gesture; `hit-test` required; canonical floor frame; Scene Viewer `mode=ar_preferred` when WebXR AR is unavailable; 3D fallback |
| `wall` | vertical-plane `.usdz` / Quick Look | hosted composed `.glb` / **WebXR hit-test (ADR-040)**; Scene Viewer fallback | vertical hit surfaces only; canonical wall frame; Scene Viewer `enable_vertical_placement=true` as fallback; physical-device confirmation |

## Android floor/wall WebXR viewer (ADR-040, for now)

Owner decision 2026-12-05. `immersive-ar` with `hit-test` (required) and `dom-overlay` (optional), started from a tap. A reticle follows hits whose normal matches the placement (floor: up; wall: horizontal); a tap places the composed GLB in the canonical frame (floor: +Y up, +Z toward the viewer; wall: +Z = wall normal toward the viewer, +Y up), real size. Interactions as in the image viewer. Without WebXR AR: explanation, 3D preview and "Try Google Scene Viewer instead" (HTTPS pages). One switch restores Scene Viewer as the primary viewer: `ANDROID_PLANE_VIEWER` (packages/platform-launch).

## Android Scene Viewer intent requirements (fallback for floor/wall while ADR-040 applies)

For floor/wall, construct a validated Chrome `intent://arvr.google.com/scene-viewer/1.0?...#Intent;...;end;` with:

- `file`: HTTPS URL of a **composed, fully accessible GLB**. Scene Viewer does not load browser `blob:` URLs as exported full scenes reliably.
- `mode=ar_preferred`: AR first, 3D fallback (Google app intent).
- `S.browser_fallback_url`: URL for graceful fallback in a web-launched Google app intent.
- Optional `link`: one primary CTA URL supported by native viewer.
- Optional `title`, `resizable`.
- **Wall only:** `enable_vertical_placement=true`.

Use the Google app package for the broad `ar_preferred` flow. If deciding to use `com.google.ar.core` for `ar_only`, implement its **different documented parameters**, and record an ADR. Do not use `ar_only` against the Google app target.

Google docs: https://developers.google.com/ar/develop/scene-viewer

## Android image tracking

Use a normal HTTPS public page to launch `immersive-ar` WebXR with the image tracking extension available to that browser. Feature detection, registration, XR frame results, pose updates and lifecycle belong to the image viewer. Experimental Chrome flag instructions may be shown, but setting flags cannot be automated.

No MindAR, Zappar, AR.js, hosted image recognition, or Scene Viewer fallback for *tracking*. An unsupported viewer may show regular 3D preview and a compatibility explanation.

## Apple

All three modes compile to USDZ. Use Safari-compatible `<a rel="ar">` launch and native Quick Look. Image mode uses `Preliminary_ReferenceImage` and the image relationship; floor/wall use plane alignment metadata. Quick Look CTA/banner is a native limited surface, not arbitrary HTML interaction. Serve correct MIME and HTTPS assets.

## Public page resolution

1. Read published immutable revision and placement mode.
2. On iOS Safari-compatible device: Quick Look action for USDZ.
3. On Android: image => WebXR image-tracking start UI; floor/wall => WebXR hit-test start UI (ADR-040), Scene Viewer as fallback.
4. Desktop/unsupported: 3D preview, asset/target information, clear compatibility state.
5. Preserve all external links on landing page; route only supported primary links to native actions.

Never infer that native AR actually started from mere page load. Capture only observable launch intent and supported result signals.
