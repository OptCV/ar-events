# ROADMAP.md — Stages and Go/No-Go Gates

## P0 — Reality checks / feasibility

**Goal:** validate all risky runtime boundaries before polishing authoring UI.

- Apple image-anchor USDZ; Quick Look recognition on a real iPhone.
- Apple horizontal/vertical plane anchor exports on supported device.
- Android experimental native WebXR image tracking on a compatible Chrome build.
- Android floor Scene Viewer intent and fallback.
- Android wall Scene Viewer `enable_vertical_placement=true` on a real device.
- PNG alpha GLB + USDZ render visibly transparent in Scene Viewer and Quick Look.
- Cloudflare Containers resource viability for Python/OpenUSD/Blender toolchain.

**Gate:** reproducible test assets, source code, test device/version matrix and known failure modes. If a platform fails, record a blocker and product decision; do not fake success.

## P1 — Infrastructure vertical slice

Vite React/CSS Modules UI, Hono API, PostgreSQL + Drizzle/Hyperdrive, Cloudflare R2, auth, asset upload, published/private states, basic logging. **Gate:** a creator can securely create a draft and upload/retrieve a checked asset.

## P2 — Image-to-AR generator

Upload transparent PNG, set dimensions/alpha mode, generate GLB + USDZ via durable conversion, preview, save derivative, download. **Gate:** acceptance fixtures and native visual tests pass.

## P3 — Canonical scene editor

Placement mode selector, model/image nodes, inspector, camera/gizmos, save draft, undo/redo, labels/graphics, scene hierarchy. **Gate:** saved scene roundtrips; real-world dimensions verified.

## P4 — Interactions and compatibility

Actions registry, native primary CTA mapping, WebXR overlay interactions, Scene Viewer `link`, landing-page fallback, matrix in editor. **Gate:** no unsupported action silently disappears.

## P5 — Exporters and hosted viewers

iOS image/floor/wall USDZ exporter; Android image experimental WebXR runtime; Android floor/wall one compiled Scene Viewer GLB; feature detection, error states. **Gate:** all target runtime acceptance cases.

## P6 — Publishing, sharing and hardening

Cloudflare Workflows, retries/idempotency, immutable output keys, stable URL, QR code, preview, statuses, analytics, device compatibility, security, performance and accessibility audits. **Gate:** edit/republish retains last-good URL and output during errors.

## Prioritization rule

Build minimum testable end-to-end vertical slices. Treat optional cutout/extrusion, audio, video, complex hotspots and team features as post-MVP unless user explicitly reprioritizes them.

## Spec review findings (2026-11-14)

Conflicts resolved by ADR:

| # | Finding | Resolution |
|---|---|---|
| 1 | Runtime IDs: MASTER_PROMPT §8 has 5 (`ios_quicklook_plane`), CAPABILITIES.md has 6 | ADR-007: six runtimes |
| 2 | Support vocabulary differs (MASTER_PROMPT §8 vs CAPABILITIES.md vs §7 badges) | ADR-007: CAPABILITIES.md vocabulary + badge mapping |
| 3 | No canonical coordinate frame; wall/image axis conventions undocumented by vendors | ADR-005 + P0 orientation probes (H1–H3) |
| 4 | `usdchecker`/`usdzip` CLIs are not in pip `usd-core` 26.x; Apple checker is macOS-only | ADR-008 |
| 5 | WebP is an accepted upload type but is not core glTF and is not allowed in USDZ | ADR-009: normalize to PNG first (pending) |
| 6 | Table names differ (`user_accounts`/`revisions` in MASTER_PROMPT §9 vs `users`/`experience_revisions` in DATA_MODEL.md) | Use DATA_MODEL.md names when migrations are written |
| 7 | Package name `capability-registry` (ARCHITECTURE.md) vs `capabilities` (AGENTS.md) | `packages/capabilities` |

Open questions / feasibility risks (not resolved by code):

| Risk | Impact | Mitigation / next proof |
|---|---|---|
| Chrome WebXR image tracking ships only behind `chrome://flags` (WebXR incubations) and its API shape (`trackedImages`, `getImageTrackingResults`) is a draft | Most real Android visitors in image mode will get the 3D-preview fallback, not AR | Adapter + probe built. 2026-11-14: tracking + DOM overlay worked on one Chrome 157 device (AND-IMG-01 PARTIAL; flag state not recorded). Still need AND-IMG-02 (default config) to confirm how many visitors fall back. Product owner should accept this explicitly |
| UA-reported tracked-image width echoes the registered width (Chrome 157) | Cannot auto-detect a print at the wrong scale; content will be mis-scaled silently | ADR-012: never use it as evidence; public page tells creators/visitors the exact print width; physical size checked by humans |
| Native viewers fetch assets without cookies/headers | "Signed access for drafts" cannot use auth headers for Scene Viewer/Quick Look; private test links need unguessable, expiring capability URLs in the path/query | Design in P1 R2 work; intent encoder already preserves query strings |
| Scene Viewer / Quick Look honouring `doubleSided`, BLEND sorting, and USD `opacityThreshold` | Transparent/two-sided cards may render differently | `alpha-steps` (double-sided) + alpha P0 cases; fallback: emit back-face geometry |
| Baked text/panels for Scene Viewer & Quick Look need server-side text rasterization | P4 dependency on a font/raster pipeline (licensing, determinism) | Plan as its own spike before P4 |
| Model (glTF→USD) conversion fidelity and cost (materials, animation, Blender) | Container size/time unknown; flat images measured only | Benchmark before committing to Cloudflare Containers vs external worker |
| Auth provider unspecified | Blocks P1 ownership/authZ | Owner decision needed |
| EXIF orientation in JPEG | Raw-byte embedding may display rotated | Normalize when orientation ≠ 1 (ADR-009) |
| In-app browsers (social apps) often lack `rel="ar"` / intent handling | Launch silently fails | `resolveRuntime` treats missing Quick Look as preview; add "open in Safari/Chrome" guidance |

## Dependency order for the next phases

P0 device results (axes, alpha, CTA) → P2 converter adjustments → P4 compilers. P1 infrastructure is independent of device results and can proceed in parallel once auth is decided. The Android WebXR probe gates the P5 image runtime scope.

## Phase 1 plan (2026-11-14)

**Gate (unchanged):** a creator can securely create a draft and upload/retrieve a checked asset.
**Locked by ADRs:** Vite + React + TS + CSS Modules, Hono on Workers, PostgreSQL + Drizzle + Hyperdrive, R2, Better Auth (ADR-013), single same-origin Worker (ADR-014, to verify). Platform routing (ADR-002) is untouched; P1 builds no AR runtime code.

| Slice | Deliverable | Verification | Depends on |
|---|---|---|---|
| P1-1 Skeleton | `apps/web` (React 19, React Router, TanStack Query, CSS Modules + DESIGN.md tokens) and `apps/api` (Hono) built into one Worker with `@cloudflare/vite-plugin`; `/api/health`; SPA fallback | `vite dev` serves both in workerd; prod build routes `/api/*` → Worker (Playwright) | — |
| P1-2 Database | `packages/db`: Drizzle schema = Better Auth CLI tables + `experiences`, `experience_revisions`, `assets`, `asset_derivatives`, `processing_jobs`, `generated_outputs`; FKs to `user.id`; constrained enums; unique slugs; drizzle-kit migrations; local Postgres via Docker | migrate up on empty DB; schema tests (constraints, cascades) against Dockerised Postgres | P1-1 |
| P1-3 Auth | Port spike config into `apps/api`; sign-up/in/out UI; `requireSession` middleware; Origin/content-type guard for mutations | spike checks re-run as integration tests; Playwright login flow; **edge test on Paid account** (CPU, Secure cookie, revocation with Hyperdrive caching disabled) | P1-2 |
| P1-4 Experiences API | `POST/GET /api/experiences`, `GET/PATCH/DELETE /api/experiences/:id`, `PUT /:id/draft` validated by `packages/schema` | cross-user access returns 404, never 403/200 (authZ tests); draft round-trip | P1-3 |
| P1-5 Uploads (R2) | `POST /api/assets/uploads` → pending asset + generated key `users/{uid}/assets/{id}/original`; Worker-streamed upload with size cap, magic-byte + header checks (reuse `readImageInfo`), SHA-256; explicit role (`tracking-image` / `display-image` / `model`); private read via short-lived signed URL | oversize, spoofed MIME, decompression-bomb dimensions rejected; checksum stored; other users cannot read | P1-4 |
| P1-6 Dashboard | Login, experience list, create draft, upload asset with progress and errors (DESIGN.md states) | Playwright happy path + accessibility checks | P1-5 |

**Owner decisions (resolved 2026-11-14, ADR-015):** Neon PostgreSQL (US East) + Hyperdrive; Resend; Workers Paid; Worker-streamed uploads now, upload service designed for presigned and multipart uploads later.

**Execution order agreed with the owner (one milestone per session, each verified and committed separately):**

| Milestone | Slices | Status |
|---|---|---|
| M1 Application skeleton | P1-1 | **Done locally** (ADR-016); edge deploy not yet verified |
| M2 Database | P1-2 (+ Hyperdrive binding, connection management, no-cache config for consistency-sensitive reads) | **Done locally** (ADR-017); production migrations await owner approval; edge not verified |
| M3 Authentication | P1-3 (+ Resend email verification and password recovery; public sign-up gated until complete) | **Done**: local (ADR-019) + Neon development (NEON-DEV-01) + edge on isolated dev Worker (REMOTE-AUTH-01 9/9); email flows pending Resend |
| M4 Experience management | P1-4 + dashboard layout + image/floor/wall placement selector + scene configuration API | **Done**: local (ADR-021) + edge on the isolated dev Worker (REMOTE-CONTENT-01, 2026-11-22) |
| M5 Asset storage | P1-5 (+ previews and metadata; storage logic separate from UI; presigned/multipart-ready interface) | **Done**: local (ADR-022) + edge with real R2 `ar-creator-assets-dev` (REMOTE-CONTENT-01 8/8, 2026-11-22). **Phase 1 gate met on the dev environment**; production not deployed |

## Phase 2 plan (2026-11-22)

**Gate (unchanged):** acceptance fixtures and native visual tests pass. **Host decision (owner, 2026-11-22):** USDZ conversion runs in Cloudflare Containers (ADR-023).

| Milestone | Scope | Status |
|---|---|---|
| M6 Conversion pipeline | Display image → GLB (Worker) + USDZ (Container) through a Workflow; streaming alpha analysis; settings (width cm/in, alpha mode + cutoff, orientation, origin, sides); derivative storage with provenance and reuse; signed downloads; "Make AR object" page with preview backgrounds, status and earlier versions | **Done**: local (ADR-023) + edge with Workflow + Cloudflare Container (REMOTE-CONVERT-01, 2026-11-22) |
| M7 Preview and reuse | 3D preview of the generated GLB in the page (three.js, lazy-loaded); alpha-edge highlighting; add the image object to an experience (image-object node referencing the derivative) | **Done locally** (ADR-024); deployed to the dev Worker (build `f41be26`); its UI is not covered by the remote suite |
| M8 Normalisation and budgets | WebP and EXIF-rotated JPEG → lossless PNG/JPEG before conversion (ADR-009); texture size limits / downscaled derivative for native viewer budgets | **Done; verified on the dev edge** (ADR-025, REMOTE-CONVERT-WEBP 2026-11-22); 2048 px budget unconfirmed on devices |
| Gate | Native visual tests of the alpha fixtures through the product (IOS-ALPHA-01, AND-ALPHA-01 with generated files) | Needs devices |

## Phase 3 plan (2026-11-22)

**Gate (unchanged):** saved scene roundtrips; real-world dimensions verified. Started while the Phase 2 gate waits for devices (Android Scene Viewer issue deferred by the owner).

| Milestone | Scope | Status |
|---|---|---|
| M9 Editor workspace and viewport | Object tree (left), three.js viewport (centre, lazy) with the anchor reference drawn per placement mode in canonical axes (floor grid, wall plane, tracking image at its printed size), image objects rendered from their GLBs with node transforms, selection from tree or viewport, show/hide, inspector (right) with real size from the loaded file; stacked on phones; labelled as a 3D preview, not AR | **Done locally** (ADR-027); not deployed |
| M10 Transforms and history | Numeric position (cm) / rotation (degrees, quaternion stored) / scale with snapping; move/rotate/scale gizmos with an explicit tool; lock, duplicate, delete; ground-align, wall-flush, fit-to-target; undo/redo over autosave | **Done locally** (ADR-028); not deployed |
| M11 More content | Uploaded GLB models, text, panels, primitives; reusable asset library in the editor; bounds, polygon and texture budgets per object | **Done locally** (ADR-029); not deployed |
| Gate | Roundtrip (save → reload → identical scene, schema-validated) for every node kind; real-world dimensions shown in the editor equal the files' dimensions (tests), then on devices with the Phase 2 checklist | — |

Actions, the primary CTA and capability previews stay in P4 (Interactions and compatibility).

## Phase 4 plan (2026-11-22)

**Gate (unchanged):** no unsupported action silently disappears.

| Milestone | Scope | Status |
|---|---|---|
| M12 Actions in the editor | Create/edit/delete actions (web link, email, phone, show/hide an object, play a model animation); tap action per object; hotspots; the primary button (web links only, one per experience); edits that keep the scene valid (deleting an object removes the actions that target it, with a notice); undo covers actions | **Done locally** (ADR-030); not deployed |
| M13 Interaction plan and compatibility matrix | One pure plan per runtime: where the primary button and every action end up (Quick Look banner, Scene Viewer `link`, WebXR overlay/tap, experience page); launch builders fed from it; compatibility matrix and experience-page preview in the editor; readiness warnings; tests that every action is reachable on every runtime | **Done locally** (ADR-031); not deployed. **Phase 4 gate met in code** (exhaustive test); execution of the routes is P5 |

The runtimes that execute the plan (USDZ/GLB exporters, WebXR viewer, public page) are P5/P6.

## Phase 5 plan (2026-11-23)

**Gate (unchanged):** all target runtime acceptance cases (device runs).

| Milestone | Scope | Status |
|---|---|---|
| M14 Scene compiler: composed GLB | One compiler in the converter container (Python) for both platforms. Compile request = canonical scene + its files (image-object GLBs, model GLBs); visible nodes only; scene node ids kept on GLB nodes (for WebXR taps/show-hide); models merged losslessly (meshes, materials, textures, skins, animations); shapes as geometry; text/panels rasterised with a bundled open-licence font (same layout as the editor, which loads the same font); Scene Viewer limits enforced; Khronos glTF Validator in tests | **Done locally** (ADR-032); not deployed |
| M15 Scene compiler: USDZ | Same nodes to USD with anchoring per placement (image reference image / horizontal / vertical plane); our own glTF→USD static-mesh converter (PBR textures, alpha modes, hierarchy; animations/skins/compressed meshes reported as not carried over); unlit text/panels; validator + structural checks | **Done locally** (ADR-033); not deployed |
| M16 Compile pipeline and device test links | Workflow job compiling a draft into GLB + USDZ (reused by content hash); "Test on device" with a short-lived signed link (QR) that routes per PLATFORM_ROUTING (Quick Look with banner handler, Scene Viewer intent with `link`, WebXR start page) with a desktop 3D fallback | **Done; verified on the dev edge** (ADR-034, REMOTE-BUILD 2026-11-23) |
| M17 Android WebXR image viewer | Hosted viewer for image placement: feature detection, start UI after a gesture, tracking states, the composed GLB on the tracked image, overlay buttons and taps per the interaction plan (ADR-031), error and unsupported states with 3D fallback | **Done locally** (ADR-035); AR session not device-tested |
| Gate | Device acceptance cases for all six runtimes (checklist extends the Phase 2 one) | Needs devices |

## Phase 6 plan (2026-11-23)

**Gate (unchanged):** edit/republish retains the last-good URL and output during errors.

| Milestone | Scope | Status |
|---|---|---|
| M18 Publish and stable URL | Publish promotes a ready build atomically (draft unchanged → its build; otherwise build first, promote only when every file is ready — a failed build never replaces the live one); stable public page `/x/{slug}` (same routing as the test page, no expiry); unpublish; superseded builds pruned, the published one kept; publishing status in the editor and dashboard | **Done; on the dev edge** (ADR-036, REMOTE-PUBLISH 2026-11-23); **Phase 6 gate met in tests** |
| M19 Public page and analytics | Landing page polish (description, share QR, print sheet for image targets), anonymous aggregate analytics (views, AR launches per runtime; no personal data) | **Done; on the dev edge** (ADR-037, migration 0007 applied, REMOTE-PUBLISH 2026-11-23) |
| M20 Hardening | Security review of public endpoints (rate limits), performance (lazy routes, bundle budget), accessibility audit, load check | **Done; on the dev edge** (ADR-038, REMOTE-PUBLIC-RATE-LIMIT 2026-11-24); edge load test and screen-reader passes pending |

## Phase 7 plan (2026-11-24) — launch readiness without devices or production changes

Phases 0–6 are built and on the dev edge. Phase 7 hardens what visitors and creators touch most, using only local work and the dev environment; device runs, Resend and every production step stay owner-gated (TASKS).

**Gate:** large published files stream correctly to native viewers (range requests), storage does not accumulate abandoned uploads, colours survive preparation, and `npm run check` (lint + format + typecheck) is clean.

| Milestone | Scope | Status |
|---|---|---|
| ADR-040 (owner request, 2026-12-05) | Android floor/wall switched to a WebXR hit-test viewer (Scene Viewer as fallback), one switch to revert; library View in AR included | **Done locally**; deploy and device checks pending |
| M21 Asset robustness | HTTP `Range` on signed reads (outputs, assets, derivatives: 206 / 416, `Accept-Ranges`); scheduled sweep of expired/rejected upload slots and their R2 objects; ICC → sRGB when preparing textures | **Done locally** (ADR-039); deploy pending |
| M22 Experience management | Duplicate an experience; delete with a published guard (unpublish first) and full cleanup of builds/outputs; dashboard sort/search | Not started |
| M23 Code quality | ESLint (typescript-eslint, react-hooks) + Prettier with the repo's style; `npm run check`; fix findings | Not started |

**Phase 1 risks:** Hyperdrive caching of auth reads (ADR-013 §5); request-body size limits for large model uploads; Better Auth minor-version churn (pin exact, review changelogs); `@cloudflare/vite-plugin` + monorepo layout (validated locally in M1; edge deploy pending). Client bundle is 133 KB gzip for a skeleton, mostly React + Zod 4; watch it as features land (consider `zod/mini` on the client).

### Milestone 3 findings (2026-11-14)

Three security issues were found in Better Auth 1.7.16 as configured: a reset-token leak via foreign `redirectTo`, an open redirect on verification, and login CSRF on cookieless requests. Each is fixed in our API layer and regression-tested (ADR-019). Re-check these protections whenever Better Auth is upgraded; our guards stay in place regardless. Remaining Phase 1 risk: edge behaviours (CF-Connecting-IP, Secure cookies, CPU, Hyperdrive revocation consistency) are verified only once a preview deploy is authorized.
