import {
  Component,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float } from "@react-three/drei";
import * as THREE from "three";
import { TShirtScene2D } from "./TShirtScene2D";

const LAYER_COLORS = ["#66A898", "#80BAAC", "#99CCC0", "#B3DDD3", "#C9E8DF", "#DDEEE9"];
const IDLE_SWING_RADIANS = THREE.MathUtils.degToRad(30); // +/- 30 degrees idle Y swing
const STEP_ROTATE_RADIANS = THREE.MathUtils.degToRad(30);

interface ErrorBoundaryProps {
  children: ReactNode;
  onError?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class HeroWebGLErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onError?.();
  }

  render() {
    if (this.state.hasError) {
      return <TShirtScene2D />;
    }
    return this.props.children;
  }
}

function createTapeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#0F6B5C";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = "#4FB8A3";
    ctx.fillRect(0, 0, canvas.width, 6);
    ctx.fillRect(0, canvas.height - 6, canvas.width, 6);

    ctx.strokeStyle = "#F6F4EF";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    for (let x = 20; x < canvas.width; x += 22) {
      const tall = x % 44 === 0;
      ctx.beginPath();
      ctx.moveTo(x, 12);
      ctx.lineTo(x, tall ? 48 : 30);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createRoundBadgeTexture(label: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(128, 128, 124, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#4FB8A3";
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(128, 128, 114, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#0B3D35";
    ctx.font = "700 132px 'Space Grotesk', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 128, 136);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 64, 8, 128, 64, 118);
    grad.addColorStop(0, "rgba(3, 18, 15, 0.62)");
    grad.addColorStop(0.65, "rgba(3, 18, 15, 0.22)");
    grad.addColorStop(1, "rgba(3, 18, 15, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createShirtSliceGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.34, 0.92);
  shape.quadraticCurveTo(0, 0.68, 0.34, 0.92);
  shape.lineTo(1.12, 0.44);
  shape.lineTo(0.88, -0.14);
  shape.lineTo(0.56, 0.04);
  shape.lineTo(0.56, -1.06);
  shape.lineTo(-0.56, -1.06);
  shape.lineTo(-0.56, 0.04);
  shape.lineTo(-0.88, -0.14);
  shape.lineTo(-1.12, 0.44);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.038,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 1,
    curveSegments: 6,
  });
  geo.center();
  return geo;
}

interface InteractionState {
  dragging: boolean;
  targetYaw: number;
  currentYaw: number;
  velocityYaw: number;
  gyroX: number;
  gyroY: number;
}

function HeroShirtRig({
  interactionRef,
  reducedMotion,
}: {
  interactionRef: { current: InteractionState };
  reducedMotion: boolean;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const shirtSliceGeo = useMemo(() => createShirtSliceGeometry(), []);
  const tapeTex = useMemo(() => createTapeTexture(), []);
  const badgeTex = useMemo(() => createRoundBadgeTexture("M"), []);
  const shadowTex = useMemo(() => createShadowTexture(), []);

  useEffect(() => {
    return () => {
      shirtSliceGeo.dispose();
      tapeTex.dispose();
      badgeTex.dispose();
      shadowTex.dispose();
    };
  }, [shirtSliceGeo, tapeTex, badgeTex, shadowTex]);

  useFrame((state, delta) => {
    const group = rootRef.current;
    if (!group) return;

    const st = interactionRef.current;
    if (!st.dragging) {
      if (Math.abs(st.velocityYaw) > 0.0005) {
        st.targetYaw += st.velocityYaw * delta * 60;
        st.velocityYaw *= Math.exp(-delta * 6.5);
      } else {
        st.velocityYaw = 0;
      }
    }

    const lerpRate = Math.min(1, delta * 9);
    st.currentYaw = THREE.MathUtils.lerp(st.currentYaw, st.targetYaw, lerpRate);

    const t = state.clock.elapsedTime;
    const idleSwing = reducedMotion ? 0 : Math.sin(t * 0.65) * IDLE_SWING_RADIANS;
    const idleFloatY = reducedMotion ? 0 : Math.sin(t * 1.1) * 0.055;
    const pointerParallaxY = reducedMotion ? 0 : state.pointer.x * 0.2;
    const pointerParallaxX = reducedMotion ? 0 : -state.pointer.y * 0.12;

    group.rotation.y = st.currentYaw + idleSwing + pointerParallaxY + st.gyroX;
    group.rotation.x = pointerParallaxX + st.gyroY;
    group.position.y = 0.08 + idleFloatY;
  });

  return (
    <group>
      <group ref={rootRef} position={[0, 0.08, 0]}>
        {/* Six stacked low-poly shirt layers with stepped depth */}
        <group position={[-0.08, 0, 0]}>
          {LAYER_COLORS.map((color, idx) => {
            const zOffset = -0.11 + idx * 0.044;
            const scale = 0.94 + idx * 0.012;
            return (
              <mesh
                key={color}
                geometry={shirtSliceGeo}
                position={[0, 0, zOffset]}
                scale={[scale, scale, 1]}
              >
                <meshStandardMaterial color={color} roughness={0.62} metalness={0.04} flatShading />
              </mesh>
            );
          })}
        </group>

        {/* Chest measuring-tape ribbon wrapping the front and sides */}
        <mesh position={[-0.08, 0.04, 0.0]} rotation={[0, Math.PI * 0.5, 0]}>
          <cylinderGeometry
            args={[0.62, 0.62, 0.2, 24, 1, true, -Math.PI * 0.48, Math.PI * 0.96]}
          />
          <meshStandardMaterial map={tapeTex} roughness={0.45} side={THREE.DoubleSide} />
        </mesh>

        <mesh position={[-0.08, 0.04, 0.0]} scale={[1.0, 1.0, 0.34]}>
          <boxGeometry args={[1.18, 0.2, 1.0]} />
          <meshStandardMaterial map={tapeTex} roughness={0.5} />
        </mesh>

        {/* Round white "M" badge floating in front */}
        <Float
          speed={reducedMotion ? 0 : 1.7}
          rotationIntensity={reducedMotion ? 0 : 0.12}
          floatIntensity={reducedMotion ? 0 : 0.24}
        >
          <group position={[0.96, 0.42, 0.34]} rotation={[0, -0.14, 0.04]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.29, 0.29, 0.07, 28]} />
              <meshStandardMaterial color="#4FB8A3" roughness={0.35} />
            </mesh>
            <mesh position={[0, 0, 0.038]}>
              <circleGeometry args={[0.27, 28]} />
              <meshBasicMaterial map={badgeTex} />
            </mesh>
          </group>
        </Float>

        {/* Small floating ambient tick marks */}
        {[
          { pos: [-1.18, 0.52, 0.14] as const, rot: [0.2, 0.1, -0.25] as const, color: "#4FB8A3" },
          { pos: [-1.05, -0.58, 0.22] as const, rot: [-0.1, 0.2, 0.18] as const, color: "#DDEEE9" },
          {
            pos: [1.05, -0.48, 0.18] as const,
            rot: [0.15, -0.2, -0.15] as const,
            color: "#4FB8A3",
          },
          { pos: [0.74, 0.98, -0.05] as const, rot: [0, 0.1, 0.24] as const, color: "#DDEEE9" },
        ].map((tick, idx) => (
          <Float
            key={idx}
            speed={reducedMotion ? 0 : 1.3 + idx * 0.2}
            floatIntensity={reducedMotion ? 0 : 0.18}
            rotationIntensity={reducedMotion ? 0 : 0.15}
          >
            <mesh position={tick.pos} rotation={tick.rot}>
              <boxGeometry args={[0.16, 0.036, 0.036]} />
              <meshStandardMaterial color={tick.color} roughness={0.4} />
            </mesh>
          </Float>
        ))}
      </group>

      {/* Soft floor contact shadow */}
      <mesh position={[-0.04, -1.26, -0.04]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[2.6, 1.2]} />
        <meshBasicMaterial map={shadowTex} transparent depthWrite={false} />
      </mesh>
    </group>
  );
}

interface HeroScene3DProps {
  maxDpr?: number;
  reducedMotion?: boolean;
  onFallback?: () => void;
}

export default function HeroScene3D({
  maxDpr = 2,
  reducedMotion = false,
  onFallback,
}: HeroScene3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isTabVisible, setIsTabVisible] = useState(
    typeof document === "undefined" ? true : document.visibilityState === "visible"
  );
  const [isInViewport, setIsInViewport] = useState(true);
  const [contextLost, setContextLost] = useState(false);
  const [motionNotice, setMotionNotice] = useState("");
  const [gyroEnabled, setGyroEnabled] = useState(false);

  const interactionRef = useRef<InteractionState>({
    dragging: false,
    targetYaw: 0,
    currentYaw: 0,
    velocityYaw: 0,
    gyroX: 0,
    gyroY: 0,
  });
  const lastPointerX = useRef(0);

  const needsPermissionPrompt =
    typeof window !== "undefined" &&
    "DeviceOrientationEvent" in window &&
    typeof (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> })
      .requestPermission === "function" &&
    Boolean(window.matchMedia?.("(pointer: coarse)").matches);

  useEffect(() => {
    const onVisibility = () => setIsTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) setIsInViewport(entry.isIntersecting);
      },
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Device-orientation parallax only attaches after permission is explicitly granted.
  useEffect(() => {
    if (!gyroEnabled || reducedMotion || typeof window === "undefined") return;
    const handleOrientation = (event: DeviceOrientationEvent) => {
      if (event.gamma == null || event.beta == null) return;
      interactionRef.current.gyroX = THREE.MathUtils.clamp((event.gamma / 45) * 0.16, -0.16, 0.16);
      interactionRef.current.gyroY = THREE.MathUtils.clamp(
        ((event.beta - 35) / 45) * 0.12,
        -0.12,
        0.12
      );
    };
    window.addEventListener("deviceorientation", handleOrientation, { passive: true });
    return () => window.removeEventListener("deviceorientation", handleOrientation);
  }, [gyroEnabled, reducedMotion]);

  const handleEnableTilt = async () => {
    try {
      const ctor = DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<string>;
      };
      if (typeof ctor.requestPermission === "function") {
        const res = await ctor.requestPermission();
        if (res === "granted") {
          setGyroEnabled(true);
          setMotionNotice("Tilt parallax enabled.");
        }
      }
    } catch {
      // Ignore permission rejection cleanly.
    }
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    interactionRef.current.dragging = true;
    interactionRef.current.velocityYaw = 0;
    lastPointerX.current = e.clientX;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!interactionRef.current.dragging) return;
    const dx = e.clientX - lastPointerX.current;
    lastPointerX.current = e.clientX;
    const deltaAngle = dx * 0.01;
    interactionRef.current.targetYaw += deltaAngle;
    interactionRef.current.velocityYaw = THREE.MathUtils.clamp(deltaAngle * 0.85, -0.25, 0.25);
  };

  const handlePointerEnd = () => {
    interactionRef.current.dragging = false;
  };

  const rotateBy = (delta: number, announcement: string) => {
    interactionRef.current.velocityYaw = 0;
    interactionRef.current.targetYaw += delta;
    setMotionNotice(announcement);
  };

  const resetView = () => {
    interactionRef.current.velocityYaw = 0;
    interactionRef.current.targetYaw = 0;
    setMotionNotice("3D view reset.");
  };

  if (contextLost) {
    return <TShirtScene2D />;
  }

  const isActive = isTabVisible && isInViewport && !reducedMotion;

  return (
    <HeroWebGLErrorBoundary onError={onFallback}>
      <div ref={containerRef} className="flex h-full w-full flex-col justify-between">
        <div
          role="img"
          aria-label="A 3D T-shirt with a measuring tape and size M badge"
          tabIndex={-1}
          data-testid="hero-scene-3d"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onDoubleClick={resetView}
          style={{ touchAction: "pan-y" }}
          className="h-[224px] w-full cursor-grab select-none active:cursor-grabbing sm:h-[260px]"
        >
          <Canvas
            dpr={[1, maxDpr]}
            frameloop={isActive ? "always" : "never"}
            camera={{ position: [0, 0.1, 3.65], fov: 38 }}
            gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
            onCreated={({ gl }) => {
              gl.domElement.tabIndex = -1;
              gl.domElement.setAttribute("aria-hidden", "true");
              gl.domElement.addEventListener("webglcontextlost", (ev) => {
                ev.preventDefault();
                setContextLost(true);
                onFallback?.();
              });
            }}
          >
            <ambientLight intensity={0.95} />
            <directionalLight position={[2.8, 3.5, 4.2]} intensity={1.35} color="#FFFFFF" />
            <directionalLight position={[-3.0, -1.5, 2.0]} intensity={0.45} color="#4FB8A3" />
            <HeroShirtRig interactionRef={interactionRef} reducedMotion={reducedMotion} />
          </Canvas>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-1.5 pt-2 sm:gap-2">
          <button
            type="button"
            onClick={() => rotateBy(-STEP_ROTATE_RADIANS, "Rotated shirt left.")}
            className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[12px] border border-[#DDEEE9]/35 bg-[#0A342D] px-2.5 text-[12px] font-semibold text-[#FFFFFF] transition-colors hover:bg-[#0F6B5C] sm:px-3 sm:text-[13px]"
          >
            Rotate left
          </button>
          <button
            type="button"
            onClick={() => rotateBy(STEP_ROTATE_RADIANS, "Rotated shirt right.")}
            className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[12px] border border-[#DDEEE9]/35 bg-[#0A342D] px-2.5 text-[12px] font-semibold text-[#FFFFFF] transition-colors hover:bg-[#0F6B5C] sm:px-3 sm:text-[13px]"
          >
            Rotate right
          </button>
          <button
            type="button"
            onClick={resetView}
            className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[12px] border border-[#DDEEE9]/35 bg-[#0A342D] px-2.5 text-[12px] font-semibold text-[#FFFFFF] transition-colors hover:bg-[#0F6B5C] sm:px-3 sm:text-[13px]"
          >
            Reset view
          </button>
          {needsPermissionPrompt && !gyroEnabled && (
            <button
              type="button"
              onClick={handleEnableTilt}
              className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[12px] border border-[#DDEEE9]/35 bg-[#0A342D] px-2.5 text-[12px] font-semibold text-[#DDEEE9] transition-colors hover:bg-[#0F6B5C] sm:px-3 sm:text-[13px]"
            >
              Tilt
            </button>
          )}
          <span className="sr-only" aria-live="polite">
            {motionNotice}
          </span>
        </div>
      </div>
    </HeroWebGLErrorBoundary>
  );
}
