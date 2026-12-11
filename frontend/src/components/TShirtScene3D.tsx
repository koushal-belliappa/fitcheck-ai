import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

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

  const shirtGeom = useMemo(() => createHangerShirtGeometry(), []);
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
    () => new THREE.MeshStandardMaterial({ color: "#123D32", roughness: 0.72 }),
    []
  );
  const hookMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#8B663D", roughness: 0.55 }),
    []
  );
  const tapeMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#EABC49", roughness: 0.45 }),
    []
  );

  useEffect(() => {
    return () => {
      shirtGeom.dispose();
      hookGeom.dispose();
      tapeGeom.dispose();
      shirtMat.dispose();
      hookMat.dispose();
      tapeMat.dispose();
    };
  }, [hookGeom, hookMat, shirtGeom, shirtMat, tapeGeom, tapeMat]);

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
      <ambientLight intensity={1.1} color="#FFFDF7" />
      <directionalLight position={[2.2, 3.2, 3.5]} intensity={1.45} color="#FFF9EB" />
      <group ref={groupRef} position={[0, -0.05, 0]}>
        <mesh geometry={hookGeom} material={hookMat} />
        <mesh geometry={shirtGeom} material={shirtMat} />
        <mesh geometry={tapeGeom} material={tapeMat} position={[0, 0.06, 0]} />
      </group>
    </>
  );
}

export function TShirtScene3D() {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const onVis = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  return (
    <div data-testid="signin-scene-3d" className="h-full w-full select-none">
      <Canvas
        dpr={[1, 1.75]}
        frameloop={visible ? "always" : "never"}
        camera={{ fov: 36, position: [0.35, 0.2, 3.5] }}
        gl={{ antialias: true, alpha: true }}
      >
        <HangerSettleGarment active={visible} />
      </Canvas>
    </div>
  );
}

export default TShirtScene3D;
