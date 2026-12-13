import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import {
  createCottonWeaveBumpTexture,
  createLensHighlightRimGeometry,
  createSmokedLensGeometry,
} from "./fittingLens3D";

function createHangerShirtGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.44, 0.92);
  s.lineTo(-1.05, 0.5);
  s.lineTo(-0.84, 0.08);
  s.lineTo(-0.58, 0.2);
  s.lineTo(-0.58, -1.0);
  s.lineTo(0.58, -1.0);
  s.lineTo(0.58, 0.2);
  s.lineTo(0.84, 0.08);
  s.lineTo(1.05, 0.5);
  s.lineTo(0.44, 0.92);
  s.quadraticCurveTo(0, 0.7, -0.44, 0.92);

  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.2,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.05,
    bevelThickness: 0.05,
  });
  g.translate(0, 0, -0.1);
  g.computeVertexNormals();
  return g;
}

function HangerSettleGarment({ active }: { active: boolean }) {
  const groupRef = useRef<THREE.Group>(null);
  const elapsedRef = useRef(0);

  const railGeom = useMemo(() => {
    const geom = new THREE.CylinderGeometry(0.024, 0.024, 3.6, 12);
    geom.rotateZ(Math.PI / 2);
    return geom;
  }, []);
  const shirtGeom = useMemo(() => createHangerShirtGeometry(), []);
  const cottonBumpTex = useMemo(() => createCottonWeaveBumpTexture(), []);
  const lensGeom = useMemo(() => createSmokedLensGeometry(), []);
  const lensRimGeom = useMemo(() => createLensHighlightRimGeometry(), []);
  const hookGeom = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.7, 0.84, 0),
      new THREE.Vector3(0, 1.08, 0),
      new THREE.Vector3(0.7, 0.84, 0),
    ]);
    return new THREE.TubeGeometry(curve, 18, 0.03, 8, false);
  }, []);
  const tapeGeom = useMemo(() => new THREE.BoxGeometry(1.22, 0.14, 0.3), []);

  const shirtMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#123D32",
        roughness: 0.72,
        bumpMap: cottonBumpTex,
        bumpScale: 0.016,
      }),
    [cottonBumpTex]
  );
  const lensMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#0C1815",
        transparent: true,
        opacity: 0.26,
        roughness: 0.08,
        clearcoat: 1,
        clearcoatRoughness: 0.06,
        depthWrite: false,
      }),
    []
  );
  const lensRimMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: "#DDEEE9", transparent: true, opacity: 0.65 }),
    []
  );
  const brassMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#DFB44D", metalness: 0.55, roughness: 0.32 }),
    []
  );
  const tapeMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#EABC49", roughness: 0.45 }),
    []
  );

  useEffect(() => {
    return () => {
      railGeom.dispose();
      shirtGeom.dispose();
      cottonBumpTex.dispose();
      lensGeom.dispose();
      lensRimGeom.dispose();
      lensMat.dispose();
      lensRimMat.dispose();
      hookGeom.dispose();
      tapeGeom.dispose();
      shirtMat.dispose();
      brassMat.dispose();
      tapeMat.dispose();
    };
  }, [
    brassMat,
    cottonBumpTex,
    hookGeom,
    lensGeom,
    lensMat,
    lensRimGeom,
    lensRimMat,
    railGeom,
    shirtGeom,
    shirtMat,
    tapeGeom,
    tapeMat,
  ]);

  useFrame((_, delta) => {
    if (!active || !groupRef.current) return;
    elapsedRef.current += Math.min(delta, 0.05);
    const t = elapsedRef.current;
    // Beat 4: single smooth damped hanger swing on entry (~2.2s settle)
    const decay = Math.exp(-t * 1.45);
    groupRef.current.rotation.z = Math.sin(t * 3.1) * 0.14 * decay;
    groupRef.current.rotation.y = -0.2 + Math.cos(t * 2.2) * 0.1 * decay;
  });

  return (
    <>
      <ambientLight intensity={0.9} color="#DDF5ED" />
      <directionalLight position={[-2.6, 3.4, 3.0]} intensity={1.4} color="#FFF8EA" />
      <pointLight position={[-1.8, -0.8, 2.2]} intensity={1.2} color="#8B5CF6" />
      <mesh geometry={railGeom} material={brassMat} position={[0, 1.24, 0]} />
      <group ref={groupRef} position={[0, -0.05, 0]}>
        <mesh geometry={hookGeom} material={brassMat} />
        <mesh geometry={shirtGeom} material={shirtMat} />
        <mesh geometry={tapeGeom} material={tapeMat} position={[0, 0.06, 0]} />
        <group position={[-0.44, 0.22, 0.34]} rotation={[0.04, 0.08, -0.18]} scale={0.78}>
          <mesh geometry={lensGeom} material={lensMat} />
          <mesh geometry={lensRimGeom} material={lensRimMat} />
        </group>
      </group>
    </>
  );
}

export function TShirtScene3D() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [inView, setInView] = useState(true);

  useEffect(() => {
    const onVis = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => setInView(entries[0]?.isIntersecting ?? true),
      { threshold: 0.05 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const active = visible && inView;

  return (
    <div ref={containerRef} data-testid="signin-scene-3d" className="h-full w-full select-none">
      <Canvas
        dpr={[1, 1.5]}
        frameloop={active ? "always" : "never"}
        camera={{ fov: 36, position: [0.35, 0.2, 3.5] }}
        gl={{ antialias: true, alpha: true }}
      >
        <HangerSettleGarment active={active} />
      </Canvas>
    </div>
  );
}

export default TShirtScene3D;
