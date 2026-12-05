# CAPABILITIES.md — Feature Support and Fallback Registry

**Status:** planning assumptions requiring physical-device verification. Code mirror: `packages/capabilities` (keep in sync; ADR-007 vocabulary, six runtimes). No entry is device verified yet. Status codes: `native`, `compiled_visual`, `fallback_page`, `experimental`, `unsupported`, `verify`.

> **ADR-040 (2026-12-05):** Android floor/wall now use the WebXR hit-test viewer (runtimes `android_webxr_floor|wall`) and take the **Android image WebXR** column for every feature except image recognition, with `experimental` read as `verify` (hit-test and DOM overlay are shipped Chrome features). The Scene Viewer column below applies to the fallback.

| Element / behavior | iOS Quick Look | Android image WebXR | Android floor/wall Scene Viewer |
|---|---|---|---|
| 3D model | compatible USDZ geometry | Three.js GLB | composed GLB |
| Target image recognition | image anchoring | experimental WebXR extension (pose acquisition + DOM overlay seen on 1 device, Chrome 157 — AND-IMG-01 PARTIAL; stays `experimental`) | **unsupported** |
| Floor surface placement | plane anchoring | WebXR hit-test, horizontal (ADR-040, `verify`) | Scene Viewer native (fallback) |
| Wall surface placement | vertical plane anchoring | WebXR hit-test, vertical (ADR-040, `verify`) | Scene Viewer with `enable_vertical_placement=true` (fallback) |
| PNG-to-AR flat card | USD textured quad with alpha | GLB textured quad with alpha | GLB textured quad with alpha |
| Semitransparency | USD opacity, verify on device | GLB `BLEND`, verify | GLB `BLEND`, verify |
| Cutout silhouette geometry | compiled USD | compiled GLB | compiled GLB |
| Text label / static panel | compatible USD geometry/text | Three.js text/panels | baked visual GLB geometry |
| Basic shape (box, sphere, cylinder, plane; one colour) | USD geometry, verify | Three.js | composed GLB, verify |
| Logo/graphic | textured USD geometry | GLB/Three.js | composed textured GLB |
| Model animation | compatible USD animations | supported Three.js clips | native GLB supported subsets; typically first clip |
| Primary external CTA | Quick Look action/banner | WebXR DOM overlay | Scene Viewer `link` |
| Additional external links | landing page | overlay / landing page | landing page |
| Multiple clickable 3D hotspots | landing page fallback | raycast actions (feature-tested) | landing page fallback |
| Arbitrary HTML UI within AR | **unsupported** | DOM overlay if browser supports | **unsupported** |
| Custom viewer chrome | limited native options | page + DOM overlay | limited native options |
| Audio | compatible Quick Look USD audio | browser audio after gesture | documented `sound` parameter; constraints apply |
| Video planes | feature-gate / fallback | conditional, future | fallback page |
| Run creator-side JS actions inside AR | **unsupported** | controlled app actions only | **unsupported** |

## Interaction routing (ADR-031)

Computed by `planInteractions(scene, runtime)` in `packages/capabilities` — the single source for editor, API and viewers.

| Action | iOS Quick Look | Android image WebXR | Android Scene Viewer |
|---|---|---|---|
| Main button (web link) | banner `callToAction`; page opens the URL on tap (verify) + experience page | on-screen button (experimental) + experience page | `link` parameter (verify) + experience page |
| Other web/email/phone links | experience page | on-screen button (experimental), taps where assigned + experience page | experience page |
| Show/hide an object | **unavailable** (warning) | tap on an object/hotspot (experimental) | **unavailable** (warning) |
| Play a model animation | plays by itself, not on request (warning; verify) | tap (experimental) | usually loops the first clip by itself (warning; verify) |
| Tap on an object / hotspot | not supported (warning; links go to the page) | experimental raycast | not supported (warning; links go to the page) |

## Rules for compiler implementation

1. **`native`:** output a real target-runtime feature with tests.
2. **`compiled_visual`:** render a noninteractive visual representation of the node (e.g. an info card as textured mesh).
3. **`fallback_page`:** preserve the action/information on the page, and warn in the editor.
4. **`experimental`:** feature-detect on-device and show unsupported state cleanly.
5. **`unsupported`:** don't compile a fake feature. Warn, disable publishing of critical functionality or require a fallback choice.
6. **`verify`:** do not declare supported from a desktop preview alone.

## Capability registry schema sketch

```ts
type Runtime =
  | 'ios_quicklook_image' | 'ios_quicklook_floor' | 'ios_quicklook_wall'
  | 'android_webxr_image' | 'android_scene_viewer_floor' | 'android_scene_viewer_wall';
type Support = 'native' | 'compiled_visual' | 'fallback_page' | 'experimental' | 'unsupported' | 'verify';
interface CapabilityEntry {
  elementType: string;
  runtime: Runtime;
  status: Support;
  converter?: string;
  fallback?: 'landing_page' | 'static_geometry' | 'disabled';
  message: string;
  lastDeviceVerified?: { device: string; os: string; version: string; date: string };
}
```

A single primary native CTA can map to Quick Look's documented banner callback or Scene Viewer's `link`; multiple links must not pretend to be clickable in an exported GLB. Update this file after platform tests and add evidence in `TESTING.md`.
