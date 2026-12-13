import * as THREE from "three";

/**
 * Creates a procedural curved French-curve optical ruler geometry so both
 * the hero and login 3D scenes share the same translucent smoked-glass rim.
 */
export function createSmokedLensGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.76, -0.2);
  s.bezierCurveTo(-0.8, -0.54, -0.36, -0.68, 0.14, -0.56);
  s.bezierCurveTo(0.56, -0.46, 0.86, -0.16, 0.76, 0.2);
  s.bezierCurveTo(0.66, 0.56, 0.14, 0.66, -0.34, 0.52);
  s.bezierCurveTo(-0.64, 0.44, -0.74, 0.08, -0.76, -0.2);

  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.055,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.018,
    bevelThickness: 0.018,
  });
  g.translate(0, 0, -0.027);
  g.computeVertexNormals();
  return g;
}

/**
 * Creates a slim upper-edge highlight arc matching the top curve of the smoked ruler lens.
 */
export function createLensHighlightRimGeometry(): THREE.TubeGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.7, -0.22, 0.048),
    new THREE.Vector3(-0.46, -0.52, 0.048),
    new THREE.Vector3(0.08, -0.55, 0.048),
    new THREE.Vector3(0.56, -0.38, 0.048),
    new THREE.Vector3(0.73, -0.1, 0.048),
  ]);
  return new THREE.TubeGeometry(curve, 24, 0.011, 6, false);
}

/**
 * Generates a lightweight 64x64 woven cotton bump map for upper-left directional lighting.
 */
export function createCottonWeaveBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = "#989898";
    for (let y = 0; y < 64; y += 4) {
      ctx.fillRect(0, y, 64, 1);
    }
    ctx.fillStyle = "#707070";
    for (let x = 0; x < 64; x += 4) {
      ctx.fillRect(x, 0, 1, 64);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}
