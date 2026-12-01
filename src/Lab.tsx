import { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Studio, useWatch } from './three/r3f';
import { DEFAULT_CONFIG, type WatchConfig } from './three/watch';
import { HERO_STILL_BOX } from './three/heroStill';

/**
 * Development bench for the 3D model: /?lab&e=1&rx=-0.3&ry=0.5&z=13&fade=1&strapFade=1
 * &case=steel|rose|pvd &dial=green|blue|ivory|black &strap=leather|bracelet|rubber &num=batons|arabic
 *
 * Hero still (used by scripts/hero-still.mjs): /?lab&still&px=-2.55&py=0.05&z=13.4&rx=-0.3&ry=0.5&rz=0.05&env=0.1
 * renders a transparent crop of HERO_STILL_BOX world units centred on the watch, with the
 * same off-axis perspective the hero camera sees, and exposes it as window.__still (webp data URL).
 */
function Bench() {
  const q = new URLSearchParams(location.search);
  const num = (k: string, d: number) => (q.has(k) ? parseFloat(q.get(k)!) : d);
  const still = q.has('still');
  const cfg: WatchConfig = {
    caseFinish: (q.get('case') as WatchConfig['caseFinish']) ?? DEFAULT_CONFIG.caseFinish,
    dial: (q.get('dial') as WatchConfig['dial']) ?? DEFAULT_CONFIG.dial,
    strap: (q.get('strap') as WatchConfig['strap']) ?? DEFAULT_CONFIG.strap,
    numerals: (q.get('num') as WatchConfig['numerals']) ?? DEFAULT_CONFIG.numerals,
  };
  const watch = useWatch(cfg);
  const camera = useThree((s) => s.camera) as import('three').PerspectiveCamera;
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const view = useRef<[number, number, number, number, number, number] | null>(null);

  useEffect(() => {
    if (!still) return;
    // the hero camera sits on the axis at (0, 0, z) and the watch at (px, py); a view offset
    // crops the box around the watch out of that (very wide) frustum
    const z = num('z', 13.4);
    const s = 100; // virtual pixels per world unit
    const fullH = 2 * Math.tan((15 * Math.PI) / 180) * z * s;
    const fullW = fullH * 4;
    const w = HERO_STILL_BOX.w * s;
    const h = HERO_STILL_BOX.h * s;
    const cx = fullW / 2 + num('px', 0) * s;
    const cy = fullH / 2 - num('py', 0) * s;
    view.current = [fullW, fullH, cx - w / 2, cy - h / 2, w, h];
    gl.setClearColor(0x000000, 0);
    gl.toneMappingExposure = 1.04;
    let frames = 0;
    let raf = 0;
    const grab = () => {
      // wait for the watch to be compiled and shown, then a few settled frames
      if (!watch.group.visible || ++frames < 20) {
        raf = requestAnimationFrame(grab);
        return;
      }
      gl.render(scene, camera);
      (window as unknown as { __still: string }).__still = gl.domElement.toDataURL('image/webp', 0.9);
    };
    raf = requestAnimationFrame(grab);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((state) => {
    if (still) {
      // re-applied every frame: the canvas resize resets the aspect
      if (view.current) {
        camera.aspect = view.current[0] / view.current[1];
        camera.setViewOffset(...view.current);
        camera.updateProjectionMatrix();
      }
      camera.position.set(0, 0, num('z', 13.4));
      camera.lookAt(0, 0, 0);
      watch.group.position.set(num('px', 0), num('py', 0), 0);
    } else {
      camera.position.set(num('cx', 0), num('cy', 0), num('z', 13));
      camera.lookAt(num('tx', 0), num('ty', 0), 0);
      watch.group.position.x = num('px', 0);
    }
    watch.group.rotation.set(num('rx', -0.3), num('ry', 0.5), num('rz', 0));
    scene.environmentRotation.y = num('env', 1.15);
    watch.setExplode(num('e', 0));
    watch.setFade('face', num('fade', 1));
    watch.setFade('strap', num('strapFade', 1));
    watch.setTime(q.has('time') || still ? new Date(2026, 0, 1, 10, 9, 36) : new Date());
    watch.tick(still ? 0.4 : state.clock.elapsedTime);
  });
  return <primitive object={watch.group} />;
}

export default function Lab() {
  const still = new URLSearchParams(location.search).has('still');
  return (
    <div
      style={
        still
          ? { position: 'fixed', top: 0, left: 0, width: `${HERO_STILL_BOX.w * 110}px`, height: `${HERO_STILL_BOX.h * 110}px` }
          : { position: 'fixed', inset: 0, background: '#07110E' }
      }
    >
      <Canvas
        dpr={still ? 1 : [1, 2]}
        frameloop="always"
        camera={{ fov: 30, near: 0.1, far: 120, position: [0, 0, 13] }}
        gl={{ antialias: true, alpha: true, preserveDrawingBuffer: still }}
      >
        <Studio />
        <Bench />
      </Canvas>
    </div>
  );
}
