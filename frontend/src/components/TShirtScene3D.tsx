import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { TShirtScene2D } from "./TShirtScene2D";

interface SceneErrorBoundaryProps {
  children: ReactNode;
}

interface SceneErrorBoundaryState {
  hasError: boolean;
}

class WebGLErrorBoundary extends Component<SceneErrorBoundaryProps, SceneErrorBoundaryState> {
  state: SceneErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): SceneErrorBoundaryState {
    return { hasError: true };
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
    for (let x = 24; x < canvas.width; x += 24) {
      const tall = x % 48 === 0;
      ctx.beginPath();
      ctx.moveTo(x, 12);
      ctx.lineTo(x, tall ? 46 : 30);
      ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function createBadgeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#F6F4EF";
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = "#4FB8A3";
    ctx.lineWidth = 14;
    ctx.strokeRect(10, 10, 236, 236);

    ctx.fillStyle = "#0B3D35";
    ctx.font = "700 138px 'Space Grotesk', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("M", 128, 134);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function createShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 64, 8, 128, 64, 118);
    grad.addColorStop(0, "rgba(3, 18, 15, 0.58)");
    grad.addColorStop(0.65, "rgba(3, 18, 15, 0.2)");
    grad.addColorStop(1, "rgba(3, 18, 15, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function createShirtGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  // Symmetric low-poly T-shirt profile centered around origin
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

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.045,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geometry.center();
  return geometry;
}

function TShirtRig({
  gyroTilt,
  reducedMotion,
}: {
  gyroTilt: { current: { x: number; y: number } };
  reducedMotion: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);

  const shirtGeo = useMemo(() => createShirtGeometry(), []);
  const tapeTex = useMemo(() => createTapeTexture(), []);
  const badgeTex = useMemo(() => createBadgeTexture(), []);
  const shadowTex = useMemo(() => createShadowTexture(), []);

  useEffect(() => {
    return () => {
      shirtGeo.dispose();
      tapeTex.dispose();
      badgeTex.dispose();
      shadowTex.dispose();
    };
  }, [shirtGeo, tapeTex, badgeTex, shadowTex]);

  useFrame((state, delta) => {
    const group = groupRef.current;
    if (!group || reducedMotion) {
      return;
    }
    const elapsed = state.clock.elapsedTime;
    const targetY = Math.sin(elapsed * 0.75) * 0.22 + state.pointer.x * 0.24 + gyroTilt.current.x;
    const targetX = Math.cos(elapsed * 0.55) * 0.05 - state.pointer.y * 0.14 + gyroTilt.current.y;
    const step = Math.min(1, delta * 5);
    group.rotation.y = THREE.MathUtils.lerp(group.rotation.y, targetY, step);
    group.rotation.x = THREE.MathUtils.lerp(group.rotation.x, targetX, step);
  });

  return (
    <group position={[0, 0.08, 0]}>
      <group ref={groupRef}>
        {/* Low-poly T-shirt */}
        <mesh geometry={shirtGeo} position={[-0.1, 0, 0]}>
          <meshStandardMaterial color="#DDEEE9" roughness={0.62} metalness={0.05} flatShading />
        </mesh>

        {/* Measuring-tape ribbon wrapping the chest */}
        <mesh position={[-0.1, 0.05, 0.01]} rotation={[0, Math.PI * 0.5, 0]}>
          <cylinderGeometry
            args={[0.635, 0.635, 0.21, 24, 1, true, -Math.PI * 0.44, Math.PI * 0.88]}
          />
          <meshStandardMaterial
            map={tapeTex}
            roughness={0.45}
            side={THREE.DoubleSide}
            transparent={false}
          />
        </mesh>

        {/* Back wrap continuation of measuring tape */}
        <mesh position={[-0.1, 0.05, 0.0]} scale={[1.0, 1.0, 0.34]}>
          <boxGeometry args={[1.19, 0.21, 1.04]} />
          <meshStandardMaterial map={tapeTex} roughness={0.5} />
        </mesh>

        {/* Floating "M" size badge */}
        <Float
          speed={reducedMotion ? 0 : 1.8}
          rotationIntensity={reducedMotion ? 0 : 0.14}
          floatIntensity={reducedMotion ? 0 : 0.26}
        >
          <group position={[1.08, 0.62, 0.25]} rotation={[0, -0.18, 0.06]}>
            <RoundedBox args={[0.56, 0.56, 0.1]} radius={0.12} smoothness={3}>
              <meshStandardMaterial color="#4FB8A3" roughness={0.35} />
            </RoundedBox>
            <mesh position={[0, 0, 0.054]}>
              <planeGeometry args={[0.48, 0.48]} />
              <meshBasicMaterial map={badgeTex} />
            </mesh>
          </group>
        </Float>
      </group>

      {/* Soft contact shadow underneath */}
      <mesh position={[-0.05, -1.25, -0.05]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[2.5, 1.15]} />
        <meshBasicMaterial map={shadowTex} transparent depthWrite={false} />
      </mesh>
    </group>
  );
}

export default function TShirtScene3D({ reducedMotion = false }: { reducedMotion?: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isTabVisible, setIsTabVisible] = useState(
    typeof document === "undefined" ? true : document.visibilityState === "visible"
  );
  const [isInViewport, setIsInViewport] = useState(true);
  const [contextLost, setContextLost] = useState(false);
  const gyroTilt = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const onVisibility = () => setIsTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) {
          setIsInViewport(entry.isIntersecting);
        }
      },
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (reducedMotion || typeof window === "undefined") {
      return;
    }
    const handleOrientation = (event: DeviceOrientationEvent) => {
      if (event.gamma == null || event.beta == null) {
        return;
      }
      gyroTilt.current.x = THREE.MathUtils.clamp((event.gamma / 45) * 0.16, -0.16, 0.16);
      gyroTilt.current.y = THREE.MathUtils.clamp(((event.beta - 35) / 45) * 0.12, -0.12, 0.12);
    };
    window.addEventListener("deviceorientation", handleOrientation, { passive: true });
    return () => window.removeEventListener("deviceorientation", handleOrientation);
  }, [reducedMotion]);

  if (contextLost) {
    return <TShirtScene2D />;
  }

  const isActive = isTabVisible && isInViewport && !reducedMotion;

  return (
    <WebGLErrorBoundary>
      <div
        ref={containerRef}
        className="h-full w-full select-none"
        aria-hidden="true"
        tabIndex={-1}
        data-testid="tshirt-scene-3d"
      >
        <Canvas
          dpr={[1, 2]}
          frameloop={isActive ? "always" : "never"}
          camera={{ position: [0, 0.12, 3.6], fov: 38 }}
          gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
          onCreated={({ gl }) => {
            gl.domElement.tabIndex = -1;
            gl.domElement.setAttribute("aria-hidden", "true");
            gl.domElement.addEventListener("webglcontextlost", (event) => {
              event.preventDefault();
              setContextLost(true);
            });
          }}
        >
          <ambientLight intensity={0.95} />
          <directionalLight position={[2.8, 3.5, 4.2]} intensity={1.35} color="#FFFFFF" />
          <directionalLight position={[-3.0, -1.5, 2.0]} intensity={0.45} color="#4FB8A3" />
          <TShirtRig gyroTilt={gyroTilt} reducedMotion={reducedMotion} />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
