"use client";

import {
  Suspense,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import Image from "next/image";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, OrbitControls } from "@react-three/drei";
import { DRACOLoader, GLTFLoader, MeshoptDecoder } from "three-stdlib";
import MODEL_POSE from "@/lib/modelPose.json";

/** Studio pose for a model URL ("/r1234yf.glb" → models.r1234yf), else the default. */
function poseFor(src: string): [number, number, number] {
  const name = src.split("/").pop()?.replace(/\.glb$/i, "").toLowerCase() ?? "";
  const pose = (MODEL_POSE.models as Record<string, number[]>)[name] ?? MODEL_POSE.default;
  return [pose[0] ?? 0, pose[1] ?? 0, pose[2] ?? 0];
}
import { Box3, Euler, Matrix4, Quaternion, Vector3, type Group, type Mesh, type PerspectiveCamera } from "three";
import CanvasErrorBoundary from "./CanvasErrorBoundary";
import { modelPathForProduct } from "@/lib/productMedia";
import { clearModelProgress, reportModelProgress, useModelProgress } from "./modelProgress";

/**
 * The premium PDP model stage.
 *
 * Three things make this more than a `<Canvas>` with a `useGLTF` in it:
 *
 *  1. It never hard-fails. A product with no model (equipment, services) and
 *     a product whose .glb 404s both land on the same poster, because a
 *     throw inside the R3F tree would otherwise take the whole canvas — and
 *     with it the product page — down.
 *  2. It auto-fits whatever it is given. The models come out of Meshy at
 *     arbitrary scale and origin, so the framing is derived from the loaded
 *     bounding box instead of being hand-tuned per file.
 *  3. It doesn't boot WebGL until the stage is near the viewport, and it
 *     shows real load progress while it fetches — which matters a lot here,
 *     because these models are 22–95 MB each.
 */

/** Longest axis of the fitted model, in world units. The camera frames this. */
export const FIT_SIZE = 2.2;

/**
 * Studio HDRI, self-hosted.
 *
 * `<Environment preset="studio" />` would pull this exact file from
 * raw.githack.com on every page view — a third-party request per visitor,
 * rate-limited and outside our control. Same asset (Poly Haven, CC0),
 * served from our own origin.
 */
export const STUDIO_HDRI = "/hdri/studio_small_03_1k.hdr";

/**
 * Draco decoder, self-hosted for the same reason as the HDRI — drei's
 * default points at gstatic.com. Nothing in `public/` is Draco-compressed
 * today, and the decoder is only fetched when a compressed mesh is actually
 * encountered, so this costs nothing until these models get compressed.
 * Meshopt needs no download: three-stdlib bundles the decoder.
 */
const DRACO_DECODER_PATH = "/draco/";

let dracoLoader: DRACOLoader | null = null;

export function configureLoader(loader: GLTFLoader) {
  if (!dracoLoader) {
    dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(DRACO_DECODER_PATH);
  }
  loader.setDRACOLoader(dracoLoader);
  loader.setMeshoptDecoder(typeof MeshoptDecoder === "function" ? MeshoptDecoder() : MeshoptDecoder);
}

/* ────────────────────────────────────────────────────────────────────────
   Scene
   ──────────────────────────────────────────────────────────────────────── */

/**
 * Where the fitted, posed model sits in world space: its lowest and highest
 * points, and its widest reach from the turntable axis. The stage grounds
 * the contact shadow on `base` and backs the camera off until `top`, `base`
 * and `radius` all fit — a 40 kg cylinder and a 950 kg ton drum both fit the
 * same FIT_SIZE, but the drum is that wide, and the turntable swings it.
 */
export interface ModelFrame {
  base: number;
  top: number;
  radius: number;
}

/** Exact extents of `object` under the stage transform (pose ∘ fit scale ∘ centring offset). */
function measureFrame(object: Group, offset: Vector3, scale: number, pose: [number, number, number]): ModelFrame {
  const stage = new Matrix4()
    .compose(new Vector3(), new Quaternion().setFromEuler(new Euler(...pose)), new Vector3(scale, scale, scale))
    .multiply(new Matrix4().makeTranslation(offset.x, offset.y, offset.z));
  const v = new Vector3();
  const m = new Matrix4();
  let base = Infinity;
  let top = -Infinity;
  let radius = 0;
  object.traverse((child) => {
    const mesh = child as Mesh;
    const position = mesh.isMesh ? mesh.geometry.getAttribute("position") : undefined;
    if (!position) return;
    m.multiplyMatrices(stage, mesh.matrixWorld);
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(m);
      base = Math.min(base, v.y);
      top = Math.max(top, v.y);
      radius = Math.max(radius, Math.hypot(v.x, v.z));
    }
  });
  return Number.isFinite(base) ? { base, top, radius } : { base: -FIT_SIZE / 2, top: FIT_SIZE / 2, radius: FIT_SIZE / 2 };
}

/** Length of the default camera position [0, 0.15, 5.2] — the framing every cylinder was tuned at. */
const BASE_DISTANCE = Math.hypot(0.15, 5.2);
/** Breathing room around a model the camera had to back off for. */
const FRAME_MARGIN = 1.08;

/**
 * Keeps the posed model fully in frame at the stage's current aspect ratio,
 * through a full turn of the turntable: never closer than BASE_DISTANCE (so
 * the cylinders keep their tuned framing), further when the model needs it.
 * The first model snaps; later ones ease, so a size switch glides.
 */
function AutoFrame({ frame }: { frame: ModelFrame | null }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const aspect = useThree((state) => state.size.width / Math.max(1, state.size.height));
  const placed = useRef(false);

  const target = useMemo(() => {
    if (!frame) return null;
    const tan = Math.tan(((camera.fov ?? 32) * Math.PI) / 360);
    const vertical = Math.max(Math.abs(frame.base), Math.abs(frame.top)) / tan;
    const horizontal = frame.radius / (tan * aspect);
    return Math.max(BASE_DISTANCE, Math.max(vertical, horizontal) * FRAME_MARGIN + frame.radius);
  }, [frame, aspect, camera]);

  useFrame((_, delta) => {
    if (target === null) return;
    const distance = camera.position.length();
    if (Math.abs(distance - target) < 1e-3) return;
    camera.position.setLength(placed.current ? distance + (target - distance) * Math.min(1, delta * 6) : target);
    placed.current = true;
  });
  return null;
}

interface FittedModelProps {
  src: string;
  /** Called once the model is on stage, with where it sits (see ModelFrame). */
  onReady: (frame: ModelFrame) => void;
  /** Ease in (a short scale-up) when mounted — used when one model replaces another. */
  appear?: boolean;
}

export function FittedModel({ src, onReady, appear = false }: FittedModelProps) {
  const handleProgress = useCallback(
    (event: ProgressEvent<EventTarget>) => {
      if (event.lengthComputable) reportModelProgress(src, event.loaded, event.total);
    },
    [src]
  );

  // `useLoader` rather than drei's `useGLTF` purely for this fourth argument:
  // it's the only way to get byte-level progress out of the fetch. The
  // suspense cache is keyed on (loader, url) alone, so this still shares one
  // cached model with any `useGLTF(src)` elsewhere in the app.
  const { scene } = useLoader(GLTFLoader, src, configureLoader, handleProgress);

  const pose = useMemo(() => poseFor(src), [src]);
  const { object, offset, scale, frame } = useMemo(() => {
    // useGLTF hands every caller the *same* scene object, and an Object3D can
    // only have one parent — clone so two viewers of one model can coexist.
    // Geometry and material buffers stay shared; only the nodes duplicate.
    const object = scene.clone(true);
    object.updateWorldMatrix(true, true);

    const box = new Box3().setFromObject(object);
    const size = box.getSize(new Vector3());
    const center = box.getCenter(new Vector3());
    const longest = Math.max(size.x, size.y, size.z);

    const offset = center.negate();
    const scale = longest > 0 ? FIT_SIZE / longest : 1;
    return { object, offset, scale, frame: measureFrame(object, offset, scale, pose) };
  }, [scene, pose]);

  const invalidate = useThree((state) => state.invalidate);

  // Runs once the suspense has resolved, which is the stage's cue to drop the
  // loading overlay and show the orbit hint.
  useEffect(() => {
    onReady(frame);

    // In grid mode the canvas is frameloop="demand": it draws once and stops.
    // The model lands after that first frame and the HDRI that lights it
    // later still, and applying an environment map isn't a scene-graph
    // mutation R3F would notice — so ask for a handful of frames on the way
    // in. A no-op on the PDP, which renders continuously anyway.
    const timers = [0, 60, 160, 320, 640, 1200].map((delay) =>
      window.setTimeout(() => invalidate(), delay)
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [onReady, invalidate, frame]);

  // Decided at mount: a model that replaces another grows in over ~0.3 s.
  const [animate] = useState(appear);
  const groupRef = useRef<Group>(null);
  const grown = useRef(animate ? 0 : 1);
  useFrame((_, delta) => {
    if (grown.current >= 1 || !groupRef.current) return;
    grown.current = Math.min(1, grown.current + delta / 0.3);
    const ease = 1 - (1 - grown.current) ** 3;
    groupRef.current.scale.setScalar(scale * (0.9 + 0.1 * ease));
  });

  return (
    // A slight lean off vertical reads as a deliberately posed studio shot
    // rather than a perfectly upright render. Per-model pose: lib/modelPose
    // (shared with the catalogue stills, scripts/render-model-images.mjs).
    <group ref={groupRef} scale={animate ? scale * 0.9 : scale} rotation={pose}>
      <primitive object={object} position={offset} />
    </group>
  );
}

/** Sleek loading state: a progress ring over the stage's own backdrop. */
export function StageLoader({ src }: { src: string }) {
  // Isolated in its own component so progress ticks re-render the ring and
  // nothing else — in particular, not the Canvas.
  const { loaded, total } = useModelProgress(src);
  // No size to divide by (a chunked response with neither X-File-Size nor
  // Content-Length) means no honest number to show — the ring spins alone.
  const pct = total > 0 ? Math.min(99, Math.floor((loaded / total) * 100)) : null;

  return (
    <div
      className="pointer-events-none absolute inset-0 grid place-items-center"
      data-model-loader
      data-model-progress={pct ?? ""}
      role="status"
      aria-live="polite"
    >
      <span
        className="relative grid h-[52px] w-[52px] place-items-center"
      >
        <span className="absolute inset-0 rounded-full border-2 border-slate-900/10 dark:border-white/10" />
        <span className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-cyan-500/90 [animation-duration:900ms] dark:border-t-cyan-300/90" />
        {pct !== null && (
          <span className="whitespace-nowrap text-[10.5px] font-semibold tabular-nums text-white/70">{pct}%</span>
        )}
      </span>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   Reduced motion
   ──────────────────────────────────────────────────────────────────────── */

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeToReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * A model that spins on its own is exactly the continuous motion
 * `prefers-reduced-motion` exists for. Read as an external store rather than
 * effect-then-setState, so there's no spin-then-stop flash on first paint.
 */
export function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribeToReducedMotion,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false
  );
}

/* ────────────────────────────────────────────────────────────────────────
   Stage
   ──────────────────────────────────────────────────────────────────────── */

interface ModelStageProps {
  src: string;
  /** Other models this stage may be switched to (sibling sizes) — fetched once the first is up. */
  preload?: readonly string[];
  poster: ReactNode;
  badgeLabel?: string;
  badgeShort?: string;
  badgeClassName: string;
  className: string;
  onFail: () => void;
}

/**
 * One canvas for the life of the page: switching `src` (a size chip on the
 * PDP) keeps the WebGL context, holds the model already on stage while the
 * next one downloads (the Suspense fallback), then swaps it in, re-grounds
 * the shadow and re-frames the camera. Load / failure state is tracked per
 * src, so a failed size doesn't poison its siblings.
 */
function ModelStage({ src, preload, poster, badgeLabel, badgeShort, badgeClassName, className, onFail }: ModelStageProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  // The model actually on stage (the last one that finished loading) and where it sits.
  const [shown, setShown] = useState<{ src: string; frame: ModelFrame } | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = failedSrc === src;
  const ready = shown?.src === src;
  // Deferred until the stage is near the viewport: no WebGL context and, more
  // importantly, no multi-megabyte fetch for a stage the user never reaches.
  const [inView, setInView] = useState(false);
  const reducedMotion = usePrefersReducedMotion();

  const handleError = useCallback(() => {
    setFailedSrc(src);
    onFail();
  }, [onFail, src]);
  const handleReady = useCallback(
    (frame: ModelFrame) => {
      clearModelProgress(src);
      setShown({ src, frame });
    },
    [src]
  );
  const noop = useCallback(() => undefined, []);

  // Warm the cache with the sibling sizes once something is on screen, so a
  // size switch is a swap rather than a download.
  const anyShown = shown !== null;
  const preloadKey = preload?.join("|") ?? "";
  useEffect(() => {
    if (!anyShown || !preloadKey) return;
    const run = () =>
      preloadKey.split("|").forEach((path) => useLoader.preload(GLTFLoader, path, configureLoader));
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(run, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(run, 800);
    return () => window.clearTimeout(id);
  }, [anyShown, preloadKey]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const observer = new IntersectionObserver(
      (entries) => {
        // One-way latch: a product page has exactly one stage, so once it has
        // been seen, keep it mounted rather than re-uploading to the GPU when
        // the user scrolls back up.
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      // Start fetching a little before it scrolls into view.
      { rootMargin: "300px" }
    );

    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={hostRef}
      // A thumbnail is decoration inside the card's link: it must not absorb
      // the click, and nothing inside it is interactive.
      className={className}
      data-model-viewer
      data-model-mode={failed ? "poster" : "model"}
      data-model-src={src}
      data-model-status={failed ? "failed" : ready ? "ready" : "loading"}
      data-model-shown={shown?.src ?? ""}
      data-model-mounted={inView ? "true" : "false"}
    >
      {/* The poster is the floor, not just the failure case: it holds the
          tile whenever no canvas is up — off-screen, waiting for a pool
          slot, still downloading, or failed — so a card is never an empty
          box and the grid layout never shifts. The canvas paints over it
          (transparently) and it is dropped only once the model is actually
          rendering. */}
      {(failed || !shown || !inView) && (
        <span className="absolute inset-0 block" data-model-poster>
          {poster}
        </span>
      )}

      {!failed && (
        <>
          {inView && (
            <Canvas
              // Transparent, so the stage's own gradients and grid show
              // through behind the cylinder.
              gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
              dpr={[1, 2]}
              camera={{ position: [0, 0.15, 5.2], fov: 32 }}
              // Grid thumbnails sit inside the card's <Link>: the canvas must
              // not swallow the click that navigates to the product.
              className="!absolute inset-0"
            >
              {/* Kept modest: these carry the model on their own if the HDRI
                  fails, and sit under it when it doesn't. */}
              <ambientLight intensity={0.35} />
              <directionalLight position={[4, 6, 3]} intensity={0.8} />
              <directionalLight position={[-4, -1, -3]} intensity={0.2} />

              {/* Its own boundary: a missing HDRI should cost us reflections,
                  not the whole viewer. */}
              <CanvasErrorBoundary>
                <Suspense fallback={null}>
                  <Environment files={STUDIO_HDRI} />
                </Suspense>
              </CanvasErrorBoundary>

              {/* Keyed by src: a model that failed must not leave the
                  boundary tripped for the next size. */}
              <CanvasErrorBoundary key={src} onError={handleError}>
                {/* The visible loading state is DOM (see StageLoader) rather
                    than a 3D suspense fallback: it can render before the
                    WebGL context exists, and it can show real byte progress.
                    The 3D fallback is only ever the model already on stage,
                    held while the next one downloads. */}
                <Suspense
                  fallback={shown && shown.src !== src ? <FittedModel src={shown.src} onReady={noop} /> : null}
                >
                  <FittedModel key={src} src={src} onReady={handleReady} appear={anyShown && !reducedMotion} />
                </Suspense>
              </CanvasErrorBoundary>

              <AutoFrame frame={shown?.frame ?? null} />

              {/* Grounds the model at its measured lowest point (a tall
                  cylinder's base, a ton drum's rolling hoops). */}
              <ContactShadows
                position={[0, shown?.frame.base ?? -FIT_SIZE / 2, 0]}
                resolution={1024}
                scale={10}
                blur={2}
                opacity={0.5}
                far={10}
                color="#000000"
              />

              <OrbitControls
                makeDefault
                enableZoom={false}
                enablePan={false}
                autoRotate={!reducedMotion}
                autoRotateSpeed={1.5}
                // Free turntable, but clamped off the poles so the cylinder
                // can never be dragged onto its head or viewed from directly
                // underneath.
                minPolarAngle={Math.PI / 3.4}
                maxPolarAngle={Math.PI / 1.9}
              />
            </Canvas>
          )}

          {!ready && inView && <StageLoader src={src} />}

          {ready && badgeLabel && (
            <span
              data-model-badge
              // Opaque enough to read over any backdrop: the stage is near-white
              // in light mode, where the old white-on-8%-white pill measured
              // 2.5:1 and the first half of the label vanished.
              className={`pointer-events-none absolute z-20 inline-flex items-center gap-[7px] rounded-full border border-slate-200/80 bg-white/90 py-1.5 pl-[9px] pr-3 text-[10.5px] font-semibold text-slate-900 shadow-sm backdrop-blur-md dark:border-white/15 dark:bg-slate-900/85 dark:text-slate-100 ${badgeClassName}`}
            >
              <span className="h-[5px] w-[5px] rounded-full bg-cyan-500 shadow-[0_0_8px_1px_#22d3ee] dark:bg-cyan-300 dark:shadow-[0_0_8px_1px_#67e8f9]" />
              <span className={badgeShort ? "max-md:sr-only" : undefined}>{badgeLabel}</span>
              {badgeShort && <span className="md:hidden" aria-hidden>{badgeShort}</span>}
            </span>
          )}
        </>
      )}
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   Viewer
   ──────────────────────────────────────────────────────────────────────── */

export interface ProductModelViewerProps {
  /** Product SKU, e.g. "HC-R410A-25" — the primary resolution signal. */
  sku: string;
  /**
   * Product name, e.g. "R-410A Premium". Optional: a few SKUs drop the R
   * ("HC-410A-50") and are only identifiable from the name, so pass it when
   * you have it.
   */
  name?: string;
  /**
   * Explicit model path, bypassing mark resolution. `null` forces the
   * poster; omit it entirely to resolve from name/sku.
   */
  modelPath?: string | null;
  /** Rendered instead of the canvas when there's no model, or it fails. */
  poster?: ReactNode;
  /** Static product photography for the poster, if we ever ship any. */
  posterSrc?: string;
  posterAlt?: string;
  /** "3D · drag to orbit". Passed in so the caller owns the translation. */
  badgeLabel?: string;
  /** Shown instead below md ("3D"); the full label stays for screen readers. */
  badgeShort?: string;
  /** Where the badge sits inside the stage (Tailwind position classes). */
  badgeClassName?: string;
  className?: string;
  /** Notified when a resolved model turns out not to be loadable. */
  onFallback?: () => void;
  /**
   * Models this stage may switch to next (e.g. the product's other sizes),
   * preloaded once the first is up. Keep it referentially stable.
   */
  preloadPaths?: readonly string[];
}

function ProductModelViewer({
  sku,
  name = "",
  modelPath,
  poster = null,
  posterSrc,
  posterAlt,
  badgeLabel,
  badgeShort,
  badgeClassName = "bottom-[18px] left-5",
  className = "absolute inset-0",
  onFallback,
  preloadPaths,
}: ProductModelViewerProps) {
  // `undefined` means "resolve it"; an explicit `null` means "no model".
  const src = useMemo(
    () => (modelPath !== undefined ? modelPath : modelPathForProduct({ name, sku })),
    [modelPath, name, sku]
  );

  const handleFail = useCallback(() => onFallback?.(), [onFallback]);

  const fallback = posterSrc ? (
    <span className="absolute inset-0 block">
      <Image
        src={posterSrc}
        alt={posterAlt || sku}
        fill
        sizes="(max-width: 1024px) 100vw, 55vw"
        className="object-contain"
      />
    </span>
  ) : (
    poster
  );

  // No model for this product at all — equipment, services, anything that
  // isn't a cylinder. Nothing 3D is mounted and nothing is fetched.
  if (!src) {
    return (
      <div
        className={className}
        data-model-viewer
        data-model-mode="poster"
        data-model-status="poster"
        >
        <span className="absolute inset-0 block" data-model-poster>
          {fallback}
        </span>
      </div>
    );
  }

  return (
    <ModelStage
      src={src}
      preload={preloadPaths}
      poster={fallback}
      badgeLabel={badgeLabel}
      badgeShort={badgeShort}
      badgeClassName={badgeClassName}
      className={className}
      onFail={handleFail}
    />
  );
}

/**
 * Memoised deliberately.
 *
 * In `frameloop="demand"` a React re-render of the Canvas re-commits the
 * scene, and R3F invalidates on every commit — so a parent that re-renders
 * on hover (which the product cards do) would quietly redraw the whole grid
 * on mouse-move. Callers keep `poster` referentially stable (hoist it out of
 * the render) and this memo does the rest.
 */
export default memo(ProductModelViewer);
