import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildForgedTrident } from '../game/trident3d';

interface JamalTridentCanvasProps {
  /** 'hero' spans the full end-of-game showcase; 'compact' fits inside Duel/Salon banners */
  variant?: 'hero' | 'compact';
  className?: string;
}

/**
 * Detects CPU/software WebGL renderers (SwiftShader, llvmpipe, WARP)
 * purely to pace rendering cost without changing scene visuals or geometry.
 */
function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererName = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
      rendererName
    );
  } catch {
    return true;
  }
}

/**
 * Transparent Three.js WebGL canvas rendering the forged bronze/iron 3D trident.
 * Strictly pointer-events-none so it never blocks UI clicks, with full GPU disposal on unmount.
 */
export function JamalTridentCanvas({
  variant = 'hero',
  className = '',
}: JamalTridentCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const variantRef = useRef(variant);
  variantRef.current = variant;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.shadowMap.enabled = false;

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.pointerEvents = 'none';
    canvas.setAttribute('aria-hidden', 'true');
    container.appendChild(canvas);

    const scene = new THREE.Scene();

    // Studio PBR environment map (mandatory for realistic metallic bronze & forged iron)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRenderTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRenderTarget.texture;
    scene.environmentIntensity = 0.58;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const initialWidth = Math.max(container.clientWidth, 1);
    const initialHeight = Math.max(container.clientHeight, 1);
    const camera = new THREE.PerspectiveCamera(
      34,
      initialWidth / initialHeight,
      0.1,
      50
    );

    // Dark cinematic 3-point metallic lighting rig
    // 1. Warm grazing key light from front-top-left (highlights razor bronze edges)
    const keyLight = new THREE.DirectionalLight(0xffd28e, 3.3);
    keyLight.position.set(-4.6, 5.8, 5.4);
    scene.add(keyLight);

    // 2. Cool steel rim light from back-right (sculpts dark iron silhouette)
    const rimLight = new THREE.DirectionalLight(0xa3c9eb, 2.4);
    rimLight.position.set(5.4, 3.6, -4.4);
    scene.add(rimLight);

    // 3. Subtle low warm ember glow from front-bottom-right
    const emberLight = new THREE.PointLight(0xc97626, 2.0, 15, 1.8);
    emberLight.position.set(1.2, -1.8, 3.4);
    scene.add(emberLight);

    // 4. Low cool-dark hemisphere fill
    const hemiLight = new THREE.HemisphereLight(0x475469, 0x181109, 0.45);
    scene.add(hemiLight);

    // Build procedural forged trident
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const trident = buildForgedTrident(maxAnisotropy);
    scene.add(trident.group);

    let restY = -0.38;

    // Responsive framing: positions trident head cleanly between "NIVEAU JAMAL" and "VRAI JAMAL"
    // on desktop widescreen, and centers it cleanly inside the inline mobile container.
    const updateCameraAndFraming = () => {
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      const aspect = w / h;

      camera.aspect = aspect;

      if (variantRef.current === 'hero' && w >= 1024) {
        // Desktop full-stage showcase: spearhead tip sits cleanly below "NIVEAU JAMAL",
        // collar sits right above "VRAI JAMAL", dark shaft runs behind title & buttons
        trident.group.scale.setScalar(0.86);
        restY = -0.38;
        camera.fov = 34;
        camera.position.set(0, -0.35, 10.2);
        camera.lookAt(0, -0.35, 0);
      } else if (variantRef.current === 'hero') {
        // Mobile / tablet inline showcase container (300px–340px tall)
        trident.group.scale.setScalar(0.88);
        restY = -0.18;
        camera.fov = 36;
        camera.position.set(0, 0.45, 7.6);
        camera.lookAt(0, 0.45, 0);
      } else {
        // Compact Duel / Salon banner
        trident.group.scale.setScalar(0.86);
        restY = -0.22;
        camera.fov = 36;
        camera.position.set(0, 0.4, 7.5);
        camera.lookAt(0, 0.4, 0);
      }

      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };

    updateCameraAndFraming();

    const startTimeMs = performance.now();

    const applyPoseAtElapsed = (elapsedSec: number) => {
      if (prefersReducedMotion) {
        trident.group.position.y = restY;
        trident.group.rotation.y = 0.22;
        trident.group.rotation.z = 0;
        return;
      }

      // Smooth cubic ease-out rise from bottom into imposing central stance over 1.35s
      const riseDuration = 1.35;
      const t = Math.min(1, Math.max(0, elapsedSec / riseDuration));
      const easedRise = 1 - Math.pow(1 - t, 3);
      const floatOffset =
        elapsedSec > riseDuration
          ? Math.sin((elapsedSec - riseDuration) * 0.95) * 0.032
          : 0;

      trident.group.position.y = restY - 4.4 * (1 - easedRise) + floatOffset;

      // Slow majestic continuous rotation around vertical Y axis
      trident.group.rotation.y = -0.5 + elapsedSec * 0.45;
      trident.group.rotation.z = Math.sin(elapsedSec * 0.5) * 0.012;
    };

    applyPoseAtElapsed(0);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let disposed = false;
    let contextLost = false;
    let rafId = 0;
    let timeoutId = 0;

    const resizeObserver = new ResizeObserver(() => {
      if (disposed || contextLost) return;
      updateCameraAndFraming();
      const elapsedSec = (performance.now() - startTimeMs) / 1000;
      applyPoseAtElapsed(elapsedSec);
      renderer.render(scene, camera);
    });
    resizeObserver.observe(container);

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      contextLost = true;
    };
    const handleContextRestored = () => {
      contextLost = false;
      if (!disposed && !prefersReducedMotion) {
        scheduleNextFrame();
      }
    };
    canvas.addEventListener('webglcontextlost', handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', handleContextRestored, false);

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext();
      if (
        typeof WebGL2RenderingContext !== 'undefined' &&
        gl instanceof WebGL2RenderingContext &&
        typeof gl.fenceSync === 'function'
      ) {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync
            ? gl.getSyncParameter(sync, gl.SYNC_STATUS)
            : gl.SIGNALED;
          if (status === gl.UNSIGNALED) {
            timeoutId = window.setTimeout(poll, 6);
          } else {
            if (sync) gl.deleteSync(sync);
            timeoutId = window.setTimeout(cb, 80);
          }
        };
        timeoutId = window.setTimeout(poll, 6);
      } else {
        timeoutId = window.setTimeout(cb, 80);
      }
    }

    function scheduleNextFrame() {
      if (disposed || contextLost) return;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    }

    function tick() {
      if (disposed || contextLost) return;
      const elapsedSec = (performance.now() - startTimeMs) / 1000;
      applyPoseAtElapsed(elapsedSec);
      renderer.render(scene, camera);

      if (!prefersReducedMotion) {
        scheduleNextFrame();
      }
    }

    renderer.render(scene, camera);
    if (!prefersReducedMotion) {
      scheduleNextFrame();
    }

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
      resizeObserver.disconnect();
      canvas.removeEventListener('webglcontextlost', handleContextLost, false);
      canvas.removeEventListener(
        'webglcontextrestored',
        handleContextRestored,
        false
      );
      scene.remove(trident.group);
      trident.dispose();
      envRenderTarget.dispose();
      scene.environment = null;
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      data-testid="jamal-trident-canvas"
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    />
  );
}
