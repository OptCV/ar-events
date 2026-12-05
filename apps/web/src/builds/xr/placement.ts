/**
 * Placement maths for the Android WebXR floor/wall viewer (ADR-040). Pure, so it is unit-tested without a device.
 *
 * A WebXR hit-test pose has the surface normal as its +Y axis (WebXR Hit Test spec). From a hit, the anchor is built in
 * the canonical frames of ADR-005, so the composed GLB needs no per-runtime correction:
 *   floor: origin on the plane, +Y up, +Z turned horizontally toward the viewer (content faces the person);
 *   wall:  origin on the plane, +Z = the wall normal toward the viewer, +Y = world up.
 * Matrices are column-major (WebXR / three.js `Matrix4.fromArray`).
 */
export type Vec3 = readonly [number, number, number];
export type SurfaceKind = 'floor' | 'wall' | 'ceiling' | 'slope';

/** Floor: normal within ~25° of up. Wall: within ~20° of horizontal. */
const FLOOR_MIN_UP = Math.cos((25 * Math.PI) / 180);
const WALL_MAX_UP = Math.sin((20 * Math.PI) / 180);

export const normalOf = (m: ArrayLike<number>): Vec3 => [m[4]!, m[5]!, m[6]!];
export const positionOf = (m: ArrayLike<number>): Vec3 => [m[12]!, m[13]!, m[14]!];

export function surfaceKind(normal: Vec3): SurfaceKind {
  const len = Math.hypot(...normal) || 1;
  const up = normal[1] / len;
  if (up >= FLOOR_MIN_UP) return 'floor';
  if (up <= -FLOOR_MIN_UP) return 'ceiling';
  if (Math.abs(up) <= WALL_MAX_UP) return 'wall';
  return 'slope';
}

/** Column-major frame from a horizontal +Z axis (x = y × z with y = world up) and an origin. */
function frame(zx: number, zz: number, p: Vec3): Float32Array {
  const l = Math.hypot(zx, zz);
  const z = [zx / l, 0, zz / l] as const;
  const x = [z[2], 0, -z[0]] as const;
  return Float32Array.from([x[0], x[1], x[2], 0, 0, 1, 0, 0, z[0], z[1], z[2], 0, p[0], p[1], p[2], 1]);
}

/** Floor anchor at `p`, content facing the viewer at `camera`. Directly above/below the point: keeps facing −Z→+Z. */
export function floorAnchor(p: Vec3, camera: Vec3): Float32Array {
  const dx = camera[0] - p[0];
  const dz = camera[2] - p[2];
  return Math.hypot(dx, dz) < 1e-4 ? frame(0, 1, p) : frame(dx, dz, p);
}

/**
 * Wall anchor at `p` from the hit's surface normal; the normal is flipped if it points away from the viewer. Null when
 * the normal has no horizontal component (not a wall).
 */
export function wallAnchor(p: Vec3, normal: Vec3, camera: Vec3): Float32Array | null {
  let [nx, , nz] = normal;
  if (Math.hypot(nx, nz) < 1e-3) return null;
  if (nx * (camera[0] - p[0]) + nz * (camera[2] - p[2]) < 0) {
    nx = -nx;
    nz = -nz;
  }
  return frame(nx, nz, p);
}

/** The anchor for a hit pose matrix, or null when the surface does not match the placement. */
export function anchorFor(mode: 'floor' | 'wall', hitPose: ArrayLike<number>, camera: Vec3): Float32Array | null {
  const n = normalOf(hitPose);
  const kind = surfaceKind(n);
  if (mode === 'floor') return kind === 'floor' ? floorAnchor(positionOf(hitPose), camera) : null;
  return kind === 'wall' ? wallAnchor(positionOf(hitPose), n, camera) : null;
}
