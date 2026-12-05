import type { PlacementMode } from '@ar-creator/schema';

/**
 * Build output targets (ADR-007 names; stored in `generated_outputs.runtime`). The Android floor/wall target is the
 * composed GLB, which both Scene Viewer and the WebXR plane viewer display (ADR-040), so it keeps its name.
 */
export const OUTPUT_RUNTIMES = [
  'ios_quicklook_image',
  'ios_quicklook_floor',
  'ios_quicklook_wall',
  'android_webxr_image',
  'android_scene_viewer_floor',
  'android_scene_viewer_wall',
] as const;
export type OutputRuntime = (typeof OUTPUT_RUNTIMES)[number];

/** Viewer runtimes shared with the capability registry (CAPABILITIES.md): the output targets + the WebXR plane viewers. */
export const RUNTIMES = [...OUTPUT_RUNTIMES, 'android_webxr_floor', 'android_webxr_wall'] as const;
export type Runtime = (typeof RUNTIMES)[number];

/**
 * Android floor/wall viewer (ADR-040, owner decision 2026-12-05: "for now" WebXR instead of Scene Viewer). The one
 * switch: set back to 'scene_viewer' to restore ADR-002 routing everywhere (routing, interaction plans, launch page).
 */
export const ANDROID_PLANE_VIEWER: 'webxr' | 'scene_viewer' = 'webxr';

/** The viewer runtime that shows a placement on Android. */
export const androidRuntime = (mode: PlacementMode): Runtime =>
  mode === 'image' ? 'android_webxr_image' : ANDROID_PLANE_VIEWER === 'webxr' ? `android_webxr_${mode}` : `android_scene_viewer_${mode}`;

export type ResolvedRuntime =
  | { kind: 'native'; runtime: Runtime }
  | { kind: 'preview'; reason: 'desktop' | 'unsupported-browser' | 'webxr-image-tracking-unavailable' };

export interface DeviceEnv {
  /** Platform family detected from UA/feature probes. */
  os: 'ios' | 'android' | 'other';
  /** iOS: `a.relList.supports('ar')`. */
  quickLookSupported?: boolean;
  /**
   * Android image mode only: result of an actual WebXR probe (immersive-ar supported AND
   * an image tracking feature granted). Undefined = not yet probed → still route to the WebXR start UI,
   * which will run the probe after the user gesture.
   */
  webxrImageTracking?: boolean;
}

/**
 * The single, central placement × platform mapping (PLATFORM_ROUTING.md, ADR-002 as amended by ADR-040):
 *  image:  iOS → Quick Look image anchor; Android → experimental WebXR image tracking (never Scene Viewer)
 *  floor:  iOS → Quick Look horizontal;   Android → WebXR hit-test on a horizontal plane (Scene Viewer as fallback)
 *  wall:   iOS → Quick Look vertical;     Android → WebXR hit-test on a vertical plane (Scene Viewer as fallback)
 */
export function resolveRuntime(mode: PlacementMode, env: DeviceEnv): ResolvedRuntime {
  if (env.os === 'ios') {
    if (env.quickLookSupported === false) return { kind: 'preview', reason: 'unsupported-browser' };
    return { kind: 'native', runtime: `ios_quicklook_${mode}` };
  }
  if (env.os === 'android') {
    if (mode === 'image') {
      if (env.webxrImageTracking === false) return { kind: 'preview', reason: 'webxr-image-tracking-unavailable' };
      return { kind: 'native', runtime: 'android_webxr_image' };
    }
    return { kind: 'native', runtime: androidRuntime(mode) };
  }
  return { kind: 'preview', reason: 'desktop' };
}

/** Coarse UA classification. iPadOS 13+ reports as Mac, so touch support is used as a tie-breaker. */
export function detectOs(userAgent: string, maxTouchPoints = 0): DeviceEnv['os'] {
  if (/Android/i.test(userAgent)) return 'android';
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios';
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return 'ios';
  return 'other';
}
