import { describe, expect, it } from 'vitest';
import { anchorFor, floorAnchor, surfaceKind, wallAnchor, type Vec3 } from './placement.ts';

/** Column-major pose with the given +Y axis (normal) at `p` (other axes irrelevant to the maths). */
const pose = (normal: Vec3, p: Vec3) => [1, 0, 0, 0, normal[0], normal[1], normal[2], 0, 0, 0, 1, 0, p[0], p[1], p[2], 1];
const axis = (m: Float32Array, i: 0 | 1 | 2) => [m[i * 4]!, m[i * 4 + 1]!, m[i * 4 + 2]!].map((v) => Math.round(v * 1e4) / 1e4 + 0);
const cross = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!].map((v) => Math.round(v * 1e4) / 1e4 + 0);

describe('WebXR plane placement (ADR-040, canonical frames of ADR-005)', () => {
  it('classifies surfaces by their normal', () => {
    expect(surfaceKind([0, 1, 0])).toBe('floor');
    expect(surfaceKind([0.3, 0.95, 0])).toBe('floor'); // ~17° tilt
    expect(surfaceKind([0, -1, 0])).toBe('ceiling');
    expect(surfaceKind([0, 0, 1])).toBe('wall');
    expect(surfaceKind([0.95, 0.3, 0])).toBe('wall'); // ~17° from horizontal
    expect(surfaceKind([0.7, 0.7, 0])).toBe('slope');
  });

  it('floor: origin at the hit, +Y up, +Z toward the viewer, right-handed', () => {
    const m = floorAnchor([1, 0, -2], [1, 1.5, 0]);
    expect([m[12], m[13], m[14]]).toEqual([1, 0, -2]);
    expect(axis(m, 1)).toEqual([0, 1, 0]);
    expect(axis(m, 2)).toEqual([0, 0, 1]); // viewer is at +Z of the hit
    expect(axis(m, 0)).toEqual([1, 0, 0]);
    expect(cross(axis(m, 0), axis(m, 1))).toEqual(axis(m, 2));
    const side = floorAnchor([0, 0, 0], [3, 1.5, 0]); // viewer to the +X side
    expect(axis(side, 2)).toEqual([1, 0, 0]);
    expect(axis(floorAnchor([0, 0, 0], [0, 1.5, 0]), 2)).toEqual([0, 0, 1]); // straight above: default facing
  });

  it('wall: +Z = wall normal toward the viewer, +Y world up; a normal pointing into the wall is flipped', () => {
    const m = wallAnchor([0, 1.2, -3], [0, 0, 1], [0, 1.5, 0])!;
    expect(axis(m, 2)).toEqual([0, 0, 1]);
    expect(axis(m, 1)).toEqual([0, 1, 0]);
    expect(cross(axis(m, 0), axis(m, 1))).toEqual(axis(m, 2));
    expect([m[12], m[13], m[14]]).toEqual([0, Math.fround(1.2), -3]);
    expect(axis(wallAnchor([0, 1.2, -3], [0, 0, -1], [0, 1.5, 0])!, 2)).toEqual([0, 0, 1]);
    // A slightly tilted wall normal is levelled: content stays upright.
    expect(axis(wallAnchor([0, 1, -3], [0, 0.2, 0.98], [0, 1.5, 0])!, 1)).toEqual([0, 1, 0]);
    expect(wallAnchor([0, 0, 0], [0, 1, 0], [0, 1, 1])).toBeNull();
  });

  it('only accepts hits on the surface the placement needs', () => {
    expect(anchorFor('floor', pose([0, 1, 0], [0, 0, -1]), [0, 1.5, 0])).not.toBeNull();
    expect(anchorFor('floor', pose([0, 0, 1], [0, 1, -1]), [0, 1.5, 0])).toBeNull();
    expect(anchorFor('wall', pose([0, 0, 1], [0, 1, -1]), [0, 1.5, 0])).not.toBeNull();
    expect(anchorFor('wall', pose([0, 1, 0], [0, 0, -1]), [0, 1.5, 0])).toBeNull();
  });
});
