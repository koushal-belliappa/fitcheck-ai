import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import * as THREE from "three";
import {
  createCottonWeaveBumpTexture,
  createLensHighlightRimGeometry,
  createSmokedLensGeometry,
} from "./fittingLens3D";

export interface FittingTableScene3DProps {
  externalYawRad: number;
  paused: boolean;
  badgeLabel: string;
  scrollProgress: number;
  lowPower?: boolean;
  onDraggingChange?: (dragging: boolean) => void;
}

function createRulerTapeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#EABC49";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = "#8A6814";
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 2, canvas.width, canvas.height - 4);

    ctx.fillStyle = "#18211E";
    for (let x = 12; x < canvas.width; x += 16) {
      const tall = (x - 12) % 64 === 0 ? 28 : (x - 12) % 32 === 0 ? 20 : 12;
      ctx.fillRect(x, 4, 2, tall);
      ctx.fillRect(x, canvas.height - tall - 4, 2, Math.min(10, tall));
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  return tex;
}

function createTagTexture(label: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 192;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#DFD8CA";
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);

    ctx.beginPath();
    ctx.arc(96, 36, 12, 0, Math.PI * 2);
    ctx.fillStyle = "#EFE9DC";
    ctx.fill();
    ctx.strokeStyle = "#878070";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = "#515C58";
    ctx.font = "600 18px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("SAMPLE TAG", 96, 86);

    ctx.fillStyle = "#123D32";
    ctx.font = "bold 96px sans-serif";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 96, 160);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 118);
    grad.addColorStop(0, "rgba(24, 33, 30, 0.34)");
    grad.addColorStop(0.6, "rgba(24, 33, 30, 0.12)");
    grad.addColorStop(1, "rgba(24, 33, 30, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  return new THREE.CanvasTexture(canvas);
}

function createShirtExtrudeGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.46, 0.96);
  s.lineTo(-1.12, 0.52);
  s.lineTo(-0.88, 0.08);
  s.lineTo(-0.62, 0.2);
  s.lineTo(-0.62, -1.04);
  s.lineTo(0.62, -1.04);
  s.lineTo(0.62, 0.2);
  s.lineTo(0.88, 0.08);
  s.lineTo(1.12, 0.52);
  s.lineTo(0.46, 0.96);
  s.quadraticCurveTo(0, 0.72, -0.46, 0.96);

  const geom = new THREE.ExtrudeGeometry(s, {
    depth: 0.22,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.055,
    bevelThickness: 0.055,
  });
  geom.translate(0, 0, -0.11);
  geom.computeVertexNormals();
  return geom;
}

function FittingTableStage({
  externalYawRad,
  paused,
  badgeLabel,
  scrollProgress,
  dragVelocityRef,
  dragOffsetRef,
  active,
}: {
  externalYawRad: number;
  paused: boolean;
  badgeLabel: string;
  scrollProgress: number;
  dragVelocityRef: React.MutableRefObject<number>;
  dragOffsetRef: React.MutableRefObject<number>;
  active: boolean;
}) {
  const { camera } = useThree();
  const garmentGroupRef = useRef<THREE.Group>(null);
  const tapeGroupRef = useRef<THREE.Group>(null);
  const lensGroupRef = useRef<THREE.Group>(null);
  const dropProgressRef = useRef(0);

  const shirtGeom = useMemo(() => createShirtExtrudeGeometry(), []);
  const lensGeom = useMemo(() => createSmokedLensGeometry(), []);
  const lensRimGeom = useMemo(() => createLensHighlightRimGeometry(), []);
  const cottonBumpTex = useMemo(() => createCottonWeaveBumpTexture(), []);
  const chestTapeGeom = useMemo(() => new THREE.BoxGeometry(1.34, 0.16, 0.34), []);
  const hemGeom = useMemo(() => new THREE.BoxGeometry(1.24, 0.035, 0.29), []);
  const collarGeom = useMemo(
    () => new THREE.TorusGeometry(0.28, 0.045, 12, 28, Math.PI * 1.15),
    []
  );
  const hangerBarGeom = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.74, 0.86, 0),
      new THREE.Vector3(0, 1.12, 0),
      new THREE.Vector3(0.74, 0.86, 0),
    ]);
    return new THREE.TubeGeometry(curve, 20, 0.032, 8, false);
  }, []);
  const hangerHookGeom = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 1.12, 0),
      new THREE.Vector3(0, 1.28, 0),
      new THREE.Vector3(-0.08, 1.38, 0),
      new THREE.Vector3(0.06, 1.44, 0),
    ]);
    return new THREE.TubeGeometry(curve, 16, 0.025, 8, false);
  }, []);
  const sleeveTapeGeom = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.62, 0.25, 0.08),
      new THREE.Vector3(0.95, 0.12, 0.24),
      new THREE.Vector3(1.12, -0.35, 0.36),
      new THREE.Vector3(1.02, -0.92, 0.45),
      new THREE.Vector3(0.78, -1.18, 0.56),
    ]);
    return new THREE.TubeGeometry(curve, 28, 0.055, 8, false);
  }, []);
  const tagGeom = useMemo(() => new THREE.BoxGeometry(0.42, 0.56, 0.02), []);
  const tableGeom = useMemo(() => new THREE.BoxGeometry(4.6, 0.08, 2.8), []);
  const swatchGeom = useMemo(() => new THREE.BoxGeometry(0.38, 0.025, 0.28), []);
  const shadowGeom = useMemo(() => new THREE.PlaneGeometry(2.1, 1.1), []);

  const shirtMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#123D32",
        roughness: 0.72,
        metalness: 0.05,
        bumpMap: cottonBumpTex,
        bumpScale: 0.018,
        flatShading: false,
      }),
    [cottonBumpTex]
  );
  const lensMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#0F1E1A",
        transparent: true,
        opacity: 0.24,
        roughness: 0.08,
        metalness: 0.1,
        clearcoat: 1,
        clearcoatRoughness: 0.06,
        depthWrite: false,
      }),
    []
  );
  const lensRimMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#EEF7F3",
        transparent: true,
        opacity: 0.72,
      }),
    []
  );
  const collarMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#0B2720", roughness: 0.8 }),
    []
  );
  const stitchMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#E2ECE8", roughness: 0.6 }),
    []
  );
  const hangerMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#8B663D", roughness: 0.55 }),
    []
  );
  const tapeTex = useMemo(() => createRulerTapeTexture(), []);
  const tapeMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: tapeTex,
        roughness: 0.48,
        metalness: 0.08,
      }),
    [tapeTex]
  );
  const tagTex = useMemo(() => createTagTexture(badgeLabel), [badgeLabel]);
  const tagMat = useMemo(
    () => new THREE.MeshStandardMaterial({ map: tagTex, roughness: 0.6 }),
    [tagTex]
  );
  const shadowTex = useMemo(() => createContactShadowTexture(), []);
  const shadowMat = useMemo(
    () => new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
    [shadowTex]
  );
  const tableMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#EFE9DC", roughness: 0.92 }),
    []
  );

  useEffect(() => {
    return () => {
      shirtGeom.dispose();
      lensGeom.dispose();
      lensRimGeom.dispose();
      cottonBumpTex.dispose();
      lensMat.dispose();
      lensRimMat.dispose();
      chestTapeGeom.dispose();
      hemGeom.dispose();
      collarGeom.dispose();
      hangerBarGeom.dispose();
      hangerHookGeom.dispose();
      sleeveTapeGeom.dispose();
      tagGeom.dispose();
      tableGeom.dispose();
      swatchGeom.dispose();
      shadowGeom.dispose();
      shirtMat.dispose();
      collarMat.dispose();
      stitchMat.dispose();
      hangerMat.dispose();
      tapeTex.dispose();
      tapeMat.dispose();
      tagTex.dispose();
      tagMat.dispose();
      shadowTex.dispose();
      shadowMat.dispose();
      tableMat.dispose();
    };
  }, [
    chestTapeGeom,
    collarGeom,
    collarMat,
    cottonBumpTex,
    hangerBarGeom,
    hangerHookGeom,
    hangerMat,
    hemGeom,
    lensGeom,
    lensMat,
    lensRimGeom,
    lensRimMat,
    shadowGeom,
    shadowMat,
    shadowTex,
    shirtGeom,
    shirtMat,
    sleeveTapeGeom,
    stitchMat,
    swatchGeom,
    tableGeom,
    tableMat,
    tagGeom,
    tagMat,
    tagTex,
    tapeMat,
    tapeTex,
  ]);

  useFrame((state, delta) => {
    if (!active) return;

    // Beat 1: single soft drop settle onto the hanger on initial load
    dropProgressRef.current = Math.min(1, dropProgressRef.current + Math.min(delta, 0.05) * 1.6);
    const dropEase = 1 - Math.pow(1 - dropProgressRef.current, 3);
    const entryOffset = (1 - dropEase) * 0.24;

    // Drag inertia decay
    if (Math.abs(dragVelocityRef.current) > 0.0005) {
      dragOffsetRef.current += dragVelocityRef.current;
      dragVelocityRef.current *= 0.91;
    }

    // Beat 2: scroll camera 3/4 view -> front view and tape alignment
    const sp = Math.max(0, Math.min(1, scrollProgress));
    const camX = THREE.MathUtils.lerp(0.88, 0, sp);
    const camY = THREE.MathUtils.lerp(0.62, 0.12, sp);
    const camZ = THREE.MathUtils.lerp(4.05, 3.65, sp);
    camera.position.set(camX, camY, camZ);
    camera.lookAt(0, -0.05 - sp * 0.2, 0);

    const group = garmentGroupRef.current;
    if (group) {
      const t = state.clock.elapsedTime;
      const idleFloat = paused ? 0 : Math.sin(t * 1.15) * 0.032;
      const idleSwing = paused ? 0 : Math.sin(t * 0.72) * 0.14 * (1 - sp * 0.85);
      group.rotation.y = externalYawRad + dragOffsetRef.current + idleSwing;
      group.position.y = entryOffset + idleFloat - sp * 0.14;
    }

    const tape = tapeGroupRef.current;
    if (tape) {
      const reveal = Math.max(0.28, 0.5 + sp * 0.5);
      tape.scale.x = THREE.MathUtils.lerp(tape.scale.x, reveal, 0.18);
    }

    const lens = lensGroupRef.current;
    if (lens) {
      // Glide curved optical ruler smoothly along chest seam on scroll while subtly reacting to drag/pointer
      lens.position.x = THREE.MathUtils.lerp(-0.56, 0.24, sp) + dragOffsetRef.current * 0.18;
      lens.position.y =
        THREE.MathUtils.lerp(0.24, -0.06, sp) +
        (paused ? 0 : Math.sin(state.clock.elapsedTime * 0.9) * 0.02);
      lens.rotation.z = THREE.MathUtils.lerp(-0.22, 0, sp);
    }
  });

  return (
    <>
      <ambientLight intensity={1.05} color="#FFFDF7" />
      {/* Upper-left key light revealing cotton weave & sleeve fold */}
      <directionalLight position={[-2.8, 3.8, 3.2]} intensity={1.55} color="#FFFDF6" />
      <directionalLight position={[2.6, 2.8, 2.8]} intensity={0.75} color="#FFF4D8" />
      <directionalLight position={[0, -1.5, -2.0]} intensity={0.45} color="#D8EAE3" />

      {/* Cream tailor's cutting table surface & swatches */}
      <group position={[0, -1.32, 0]}>
        <mesh geometry={tableGeom} material={tableMat} receiveShadow />
        <mesh position={[-1.4, 0.055, 0.5]} rotation={[0, 0.18, 0]} geometry={swatchGeom}>
          <meshStandardMaterial color="#123D32" roughness={0.8} />
        </mesh>
        <mesh position={[-1.22, 0.075, 0.62]} rotation={[0, -0.1, 0]} geometry={swatchGeom}>
          <meshStandardMaterial color="#2D574B" roughness={0.8} />
        </mesh>
        <mesh
          geometry={shadowGeom}
          material={shadowMat}
          position={[0, 0.045, 0.1]}
          rotation={[-Math.PI / 2, 0, 0]}
        />
      </group>

      {/* Garment assembly */}
      <group ref={garmentGroupRef} position={[0, 0, 0]}>
        <mesh geometry={hangerBarGeom} material={hangerMat} />
        <mesh geometry={hangerHookGeom} material={hangerMat} />
        <mesh geometry={shirtGeom} material={shirtMat} castShadow />

        {/* Ribbed collar & stitched hem */}
        <mesh
          geometry={collarGeom}
          material={collarMat}
          position={[0, 0.94, 0.02]}
          rotation={[Math.PI * 0.1, 0, Math.PI * 0.92]}
        />
        <mesh geometry={hemGeom} material={stitchMat} position={[0, -0.96, 0]} />

        {/* Yellow measuring tape curling through sleeve & across chest */}
        <mesh geometry={sleeveTapeGeom} material={tapeMat} />
        <group ref={tapeGroupRef} position={[0, 0.06, 0]}>
          <mesh geometry={chestTapeGeom} material={tapeMat} />
        </group>

        {/* Hanging paper size tag */}
        <group position={[1.18, 0.58, 0.08]} rotation={[0, -0.12, -0.08]}>
          <mesh geometry={tagGeom} material={tagMat} />
        </group>

        {/* Translucent smoked curved tailor ruler hovering across shoulder, seam & folded sleeve */}
        <group ref={lensGroupRef} position={[-0.56, 0.24, 0.38]} rotation={[0.04, 0.08, -0.22]}>
          <mesh geometry={lensGeom} material={lensMat} />
          <mesh geometry={lensRimGeom} material={lensRimMat} />
        </group>
      </group>
    </>
  );
}

export function FittingTableScene3D({
  externalYawRad,
  paused,
  badgeLabel,
  scrollProgress,
  lowPower = false,
  onDraggingChange,
}: FittingTableScene3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const dragVelocityRef = useRef(0);
  const dragOffsetRef = useRef(0);
  const draggingRef = useRef(false);
  const lastXRef = useRef(0);

  useEffect(() => {
    const onVis = () => setTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        setInView(entries[0]?.isIntersecting ?? true);
      },
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const active = inView && tabVisible;

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    lastXRef.current = event.clientX;
    onDraggingChange?.(true);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const dx = event.clientX - lastXRef.current;
    lastXRef.current = event.clientX;
    dragOffsetRef.current += dx * 0.009;
    dragVelocityRef.current = dx * 0.005;
  };

  const endDrag = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    onDraggingChange?.(false);
  };

  return (
    <div
      ref={containerRef}
      data-testid="hero-scene-3d"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      style={{ touchAction: "pan-y" }}
      className="h-full w-full cursor-grab active:cursor-grabbing select-none"
    >
      <Canvas
        dpr={lowPower ? 1 : [1, 1.5]}
        frameloop={active ? "always" : "never"}
        camera={{ fov: 38, position: [0.88, 0.62, 4.05] }}
        gl={{ antialias: true, alpha: true }}
      >
        <FittingTableStage
          externalYawRad={externalYawRad}
          paused={paused}
          badgeLabel={badgeLabel}
          scrollProgress={scrollProgress}
          dragVelocityRef={dragVelocityRef}
          dragOffsetRef={dragOffsetRef}
          active={active}
        />
      </Canvas>
    </div>
  );
}
export default FittingTableScene3D;
