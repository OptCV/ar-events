/**
 * The in-AR scene shared by the WebXR viewers (image tracking, ADR-035; floor/wall, ADR-040): the build's composed GLB
 * under one anchor, hotspot markers, animations, and the interactions of the plan (ADR-031) — taps on objects and
 * hotspots (XR "select" + raycast), show/hide, play animation, links. The viewer only positions `anchor`.
 */
import { AnimationMixer, Clock, Color, Group, HemisphereLight, LoopOnce, Mesh, MeshStandardMaterial, PerspectiveCamera, Raycaster, Scene, SphereGeometry, type Object3D, type WebGLRenderer } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { TestBuildResponse } from '@ar-creator/contracts';
import { effectOf, findClip, tapTarget } from './interactions.ts';

export interface XrScene {
  scene: Scene;
  camera: PerspectiveCamera;
  /** Positioned by the viewer (`matrix`, matrixAutoUpdate off); hidden until placed/tracked. */
  anchor: Group;
  /** Runs an action of the plan (overlay buttons and taps). */
  apply: (actionId: string) => void;
  /** The tap → action of the object under the controller ray; false when nothing interactive was hit. */
  tap: () => boolean;
  /** Advance animations; call once per frame. */
  update: () => void;
}

export interface XrSceneHooks {
  /** A link was chosen: the viewer ends the session and opens it. */
  navigate: (href: string) => void;
  /** A short message for the overlay (e.g. a hidden object). */
  note: (text: string) => void;
}

export function buildXrScene(renderer: WebGLRenderer, gltf: GLTF, xr: TestBuildResponse['xr'], hooks: XrSceneHooks): XrScene {
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  scene.add(new HemisphereLight(0xffffff, 0x888888, 2.5));
  const anchor = new Group();
  anchor.matrixAutoUpdate = false;
  anchor.visible = false;
  const root = gltf.scene;
  anchor.add(root);
  scene.add(anchor);
  // Hotspots: the GLB has an empty node there; the viewer draws the marker (and taps find the hotspot by name).
  for (const id of xr.hotspots) {
    const node = root.getObjectByName(id);
    if (node) node.add(Object.assign(new Mesh(new SphereGeometry(0.02, 24, 12), new MeshStandardMaterial({ color: new Color('#215cc5'), emissive: new Color('#0b2a66') })), { name: `${id}__marker` }));
  }
  const mixer = new AnimationMixer(root);
  const clock = new Clock();
  const clips = gltf.animations.map((a) => ({ name: a.name, targets: a.tracks.map((tr) => tr.name.split('.')[0]!) }));

  const apply = (actionId: string) => {
    const fx = effectOf(actionId, xr);
    if (!fx) return;
    if (fx.kind === 'navigate') return hooks.navigate(fx.href);
    const target = root.getObjectByName(fx.nodeId);
    if (!target) return hooks.note('That object is hidden in this build.');
    if (fx.kind === 'toggle') {
      target.visible = !target.visible;
      return;
    }
    const subtree = new Set<string>();
    target.traverse((o) => subtree.add(o.name));
    const i = findClip(clips, fx.clip, subtree);
    if (i === null) return hooks.note(`The animation “${fx.clip}” is not in this model.`);
    mixer.clipAction(gltf.animations[i]!).reset().setLoop(LoopOnce, 1).play();
  };

  // Screen taps arrive as XR "select" events on controller 0 (overlay buttons are excluded via beforexrselect).
  const controller = renderer.xr.getController(0);
  scene.add(controller);
  const ray = new Raycaster();
  const tap = () => {
    if (!anchor.visible) return false;
    ray.setFromXRController(controller as unknown as Parameters<Raycaster['setFromXRController']>[0]);
    const hit = ray.intersectObject(anchor, true).find((h) => shown(h.object));
    if (!hit) return false;
    const chain: string[] = [];
    for (let o: Object3D | null = hit.object; o; o = o.parent) if (o.name) chain.push(o.name.replace(/__marker$/, ''));
    const target = tapTarget(chain, xr);
    if (!target) return false;
    apply(target.actionId);
    return true;
  };

  return { scene, camera, anchor, apply, tap, update: () => mixer.update(clock.getDelta()) };
}

export function shown(o: Object3D | null): boolean {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}

/** The select events of controller 0 (screen taps). */
export const tapController = (renderer: WebGLRenderer) => renderer.xr.getController(0);
