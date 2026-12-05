import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import { Group, Mesh, MeshBasicMaterial, RingGeometry, WebGLRenderer } from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { describeStartError, preflight, type PreflightResult } from '@ar-creator/webxr-image';
import type { TestBuildResponse } from '@ar-creator/contracts';
import { Alert } from '../../components/form/Alert.tsx';
import formStyles from '../../components/form/Form.module.css';
import { cx } from '../../components/cx.ts';
import { overlayButtons } from './interactions.ts';
import { anchorFor, type Vec3 } from './placement.ts';
import { buildXrScene, tapController } from './xrScene.ts';
import { linkKind, type Track } from '../track.ts';
import styles from './ImageViewer.module.css';

const ModelPreview = lazy(() => import('../../imageObjects/ModelPreview.tsx'));

type Phase = 'checking' | 'ready' | 'unsupported' | 'starting' | 'running';
type Aim = 'searching' | 'aiming' | 'placed';
const AIM_TEXT: Record<'floor' | 'wall', Record<Aim, string>> = {
  floor: { searching: 'Move your phone slowly to find the floor', aiming: 'Tap to place', placed: 'Placed — tap “Move” to put it somewhere else' },
  wall: { searching: 'Point at a wall and move your phone slowly', aiming: 'Tap to place on the wall', placed: 'Placed — tap “Move” to put it somewhere else' },
};

/**
 * Android floor/wall viewer (ADR-040, owner decision 2026-12-05): standard WebXR `immersive-ar` with the shipped
 * `hit-test` feature (no Chrome flags). A reticle follows the detected floor or wall; a tap places the build's composed
 * GLB in the canonical frame (placement.ts), at its real size. Interactions are the image viewer's (xrScene.ts).
 * Without WebXR AR it says why and offers `fallback` (Scene Viewer) and the 3D preview.
 */
/** What the viewer needs: a build (test/public page) or a single generated object (library, ADR-026). */
export type PlaneViewerInput = Pick<TestBuildResponse, 'glbUrl' | 'name' | 'xr'>;
export const NO_INTERACTIONS: TestBuildResponse['xr'] = { actions: [], taps: {}, hotspots: [], primaryActionId: null };

export default function PlaneViewer({ t, mode, track, fallback }: { t: PlaneViewerInput; mode: 'floor' | 'wall'; track?: Track; fallback?: ReactNode }) {
  const overlay = useRef<HTMLDivElement>(null);
  const gltf = useRef<GLTF | null>(null);
  const session = useRef<XRSession | null>(null);
  const [phase, setPhase] = useState<Phase>('checking');
  const [pf, setPf] = useState<PreflightResult | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [aim, setAim] = useState<Aim>('searching');
  const [note, setNote] = useState<string | null>(null);
  const overlayTap = useRef<(actionId: string) => void>(() => undefined);
  const overlayExit = useRef<() => void>(() => undefined);
  const overlayMove = useRef<() => void>(() => undefined);

  // Taps on the overlay's buttons must not also count as taps in the AR scene.
  useEffect(() => {
    const el = overlay.current;
    const stop = (e: Event) => e.preventDefault();
    el?.addEventListener('beforexrselect', stop);
    return () => el?.removeEventListener('beforexrselect', stop);
  }, []);

  // Preflight and preload, so the tap can request the session synchronously (user activation).
  useEffect(() => {
    let live = true;
    void (async () => {
      const [p, loaded] = await Promise.all([
        preflight({ isSecureContext: window.isSecureContext, xr: navigator.xr }),
        (async () => {
          if (!t.glbUrl) return false;
          gltf.current = await new GLTFLoader().loadAsync(t.glbUrl);
          return true;
        })().catch(() => false),
      ]);
      if (!live) return;
      setPf(p);
      if (!loaded) setMessage('The scene could not be loaded.');
      setPhase(loaded && p.canAttempt ? 'ready' : 'unsupported');
    })();
    return () => {
      live = false;
      void session.current?.end().catch(() => undefined);
    };
  }, [t.glbUrl]);

  const start = () => {
    if (!navigator.xr || !overlay.current) return;
    setPhase('starting');
    setMessage(null);
    track?.({ event: 'ar_tap', detail: `android_webxr_${mode}` });
    // Synchronously inside the tap handler: WebXR requires transient user activation.
    navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay'], domOverlay: { root: overlay.current } }).then(
      (s) => void run(s),
      (e: unknown) => {
        setMessage(describeStartError(e));
        setPhase('ready');
      },
    );
  };

  async function run(s: XRSession) {
    session.current = s;
    const renderer = new WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local');
    document.body.appendChild(renderer.domElement);
    let navigateTo: string | null = null;
    let endMessage: string | null = null;
    let hitSource: XRHitTestSource | null = null;
    s.addEventListener('end', () => {
      renderer.setAnimationLoop(null);
      hitSource?.cancel();
      renderer.dispose();
      renderer.domElement.remove();
      session.current = null;
      if (navigateTo) window.location.assign(navigateTo);
      setMessage(endMessage);
      setPhase('ready');
    });
    const end = (msg: string | null) => {
      endMessage = msg;
      void s.end().catch(() => undefined);
    };
    setPhase('running');
    setAim('searching');
    try {
      await renderer.xr.setSession(s);
      const viewerSpace = await s.requestReferenceSpace('viewer');
      hitSource = (await s.requestHitTestSource?.({ space: viewerSpace })) ?? null;
    } catch (e) {
      return end(`Could not start AR: ${String(e)}`);
    }
    if (!hitSource) return end('This browser started AR without surface detection (hit-test), so nothing can be placed.');

    const xs = buildXrScene(renderer, gltf.current!, t.xr, {
      navigate: (href) => {
        track?.({ event: 'link_tap', detail: linkKind(href) });
        navigateTo = href;
        end(null);
      },
      note: setNote,
    });
    // Reticle in the anchor's canonical frame: a ring on the floor (XZ) or on the wall (XY).
    const reticle = new Group();
    reticle.matrixAutoUpdate = false;
    reticle.visible = false;
    const ring = new Mesh(new RingGeometry(0.08, 0.1, 40), new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }));
    if (mode === 'floor') ring.rotation.x = -Math.PI / 2;
    reticle.add(ring);
    xs.scene.add(reticle);

    let placed = false;
    let candidate: Float32Array | null = null;
    tapController(renderer).addEventListener('select', () => {
      if (placed) return void xs.tap();
      if (!candidate) return;
      xs.anchor.matrix.fromArray(candidate);
      xs.anchor.matrixWorldNeedsUpdate = true;
      xs.anchor.visible = true;
      placed = true;
      reticle.visible = false;
      setAim('placed');
    });
    overlayTap.current = xs.apply;
    overlayExit.current = () => end(null);
    overlayMove.current = () => {
      placed = false;
      xs.anchor.visible = false;
      setAim('searching');
    };

    let last: Aim = 'searching';
    renderer.setAnimationLoop((_t, frame) => {
      if (!frame) return;
      if (!placed) {
        const ref = renderer.xr.getReferenceSpace();
        const viewer = ref ? frame.getViewerPose(ref) : null;
        candidate = null;
        if (ref && viewer && hitSource) {
          const cam: Vec3 = [viewer.transform.position.x, viewer.transform.position.y, viewer.transform.position.z];
          for (const r of frame.getHitTestResults(hitSource)) {
            const p = r.getPose(ref);
            candidate = p ? anchorFor(mode, p.transform.matrix, cam) : null;
            if (candidate) break;
          }
        }
        reticle.visible = !!candidate;
        if (candidate) {
          reticle.matrix.fromArray(candidate);
          reticle.matrixWorldNeedsUpdate = true;
        }
        const now: Aim = candidate ? 'aiming' : 'searching';
        if (now !== last) setAim((last = now));
      } else last = 'placed';
      xs.update();
      renderer.render(xs.scene, xs.camera);
    });
  }

  const buttons = overlayButtons(t.xr);
  return (
    <div className={styles.viewer} data-testid="xr-viewer" data-viewer="webxr-plane" data-mode={mode} data-phase={phase}>
      {phase === 'checking' && <p role="status">Checking AR support…</p>}
      {pf && phase !== 'running' && (
        <ul className={styles.checks} aria-label="AR checks">
          <li className={pf.secureContext ? styles.ok : styles.bad}>Secure page (HTTPS)</li>
          <li className={pf.webxr ? styles.ok : styles.bad}>WebXR in this browser</li>
          <li className={pf.immersiveAr === true ? styles.ok : styles.bad}>AR sessions on this device (ARCore)</li>
        </ul>
      )}
      {message && <Alert tone="error">{message}</Alert>}
      {(phase === 'ready' || phase === 'starting') && (
        <>
          <button type="button" className={cx(formStyles.button, styles.start)} onClick={start} disabled={phase === 'starting'} data-testid="xr-start">
            {phase === 'starting' ? 'Starting AR…' : 'View in AR'}
          </button>
          <p className={formStyles.hint}>{mode === 'floor' ? 'Point your phone at the floor, then tap to place.' : 'Point your phone at a wall, then tap to place.'}</p>
        </>
      )}
      {phase === 'unsupported' && (
        <>
          {pf && pf.messages.length > 0 && <Alert tone="info">{pf.messages.join(' ')}</Alert>}
          {fallback}
          {t.glbUrl && (
            <div className={styles.preview}>
              <Suspense fallback={<p role="status">Loading 3D preview…</p>}>
                <ModelPreview url={t.glbUrl} backdrop="light" label={`3D preview of ${t.name}. Drag to rotate, scroll to zoom.`} />
              </Suspense>
            </div>
          )}
        </>
      )}
      {/* DOM overlay: shown over the camera view while the session runs. Taps here are not XR selects. */}
      <div ref={overlay} className={styles.overlay} hidden={phase !== 'running' && phase !== 'starting'}>
        <p className={styles.status} role="status" aria-live="polite" data-status={aim}>
          {AIM_TEXT[mode][aim]}
        </p>
        {note && <p className={styles.note}>{note}</p>}
        <div className={styles.overlayButtons}>
          {aim === 'placed' &&
            buttons.map((b) => (
              <button key={b.actionId} type="button" className={cx(formStyles.button, !b.primary && formStyles.secondary)} onClick={() => overlayTap.current(b.actionId)}>
                {b.label}
              </button>
            ))}
          {aim === 'placed' && (
            <button type="button" className={cx(formStyles.button, formStyles.secondary)} onClick={() => overlayMove.current()}>
              Move
            </button>
          )}
          <button type="button" className={cx(formStyles.button, formStyles.secondary)} onClick={() => overlayExit.current()}>
            Exit AR
          </button>
        </div>
      </div>
    </div>
  );
}
