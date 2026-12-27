import * as THREE from 'three';

export interface TridentMaterials {
  agedBronze: THREE.MeshStandardMaterial;
  burnishedBronze: THREE.MeshStandardMaterial;
  forgedIron: THREE.MeshStandardMaterial;
  textures: THREE.Texture[];
}

export interface TridentBuildResult {
  group: THREE.Group;
  materials: TridentMaterials;
  dispose: () => void;
}

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Normalizes planar/extruded UVs into [0..1] based on geometry bounding box
 * so forged brushed-metal textures map crisply without stretching or blotches.
 */
function normalizeBoundingBoxUVs(geometry: THREE.BufferGeometry, tileScale = 1): void {
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox;
  if (!bb) return;
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  if (!pos || !uv) return;

  const sizeX = Math.max(bb.max.x - bb.min.x, 0.001);
  const sizeY = Math.max(bb.max.y - bb.min.y, 0.001);
  const maxSpan = Math.max(sizeX, sizeY);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const u = ((x - bb.min.x + z * 0.5) / maxSpan) * tileScale;
    const v = ((y - bb.min.y) / maxSpan) * tileScale;
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
}

/**
 * Generates fine, realistic forged hammered antique-bronze and blackened-iron
 * PBR CanvasTextures (micro-pitting + brushed forging lines, zero blotchy spots).
 */
function createForgedMetalTextures(maxAnisotropy: number): {
  bronzeMap: THREE.CanvasTexture;
  ironMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const rand = createSeededRandom(77123);

  // 1. Fine hammered micro-relief bump + roughness maps
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  if (bCtx && rCtx) {
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    rCtx.fillStyle = '#747474';
    rCtx.fillRect(0, 0, size, size);

    // Subtle fine forged micro-pits (small radius, low alpha for realistic metal grain)
    for (let i = 0; i < 1600; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const radius = 1.2 + rand() * 4.5;
      const shade = rand() > 0.5 ? 156 : 98;
      bCtx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.16)`;
      bCtx.beginPath();
      bCtx.arc(x, y, radius, 0, Math.PI * 2);
      bCtx.fill();

      const rShade = Math.floor(88 + rand() * 90);
      rCtx.fillStyle = `rgba(${rShade}, ${rShade}, ${rShade}, 0.14)`;
      rCtx.beginPath();
      rCtx.arc(x, y, radius * 1.1, 0, Math.PI * 2);
      rCtx.fill();
    }

    // Crisp fine vertical brushed-forging striations
    for (let i = 0; i < 1200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 18 + rand() * 72;
      const shade = rand() > 0.48 ? 168 : 88;
      bCtx.strokeStyle = `rgba(${shade}, ${shade}, ${shade}, 0.14)`;
      bCtx.lineWidth = 0.5 + rand() * 0.9;
      bCtx.beginPath();
      bCtx.moveTo(x, y);
      bCtx.lineTo(x + (rand() - 0.5) * 4, y + len);
      bCtx.stroke();

      const rVal = rand() > 0.5 ? 78 : 158;
      rCtx.strokeStyle = `rgba(${rVal}, ${rVal}, ${rVal}, 0.12)`;
      rCtx.lineWidth = 0.6 + rand() * 0.8;
      rCtx.beginPath();
      rCtx.moveTo(x, y);
      rCtx.lineTo(x + (rand() - 0.5) * 4, y + len);
      rCtx.stroke();
    }
  }

  // 2. Aged brushed bronze albedo map (smooth weathered antique bronze, dark smoked patina)
  const bronzeCanvas = document.createElement('canvas');
  bronzeCanvas.width = size;
  bronzeCanvas.height = size;
  const brCtx = bronzeCanvas.getContext('2d');
  if (brCtx) {
    const grad = brCtx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#967948');
    grad.addColorStop(0.32, '#7d6338');
    grad.addColorStop(0.65, '#644e2b');
    grad.addColorStop(1, '#856a3d');
    brCtx.fillStyle = grad;
    brCtx.fillRect(0, 0, size, size);

    // Subtle smoked oxidation sheen (very soft low alpha, never blotchy)
    for (let i = 0; i < 180; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = 24 + rand() * 68;
      const g = brCtx.createRadialGradient(x, y, 0, x, y, rad);
      if (rand() > 0.52) {
        g.addColorStop(0, 'rgba(186, 152, 92, 0.08)');
        g.addColorStop(1, 'rgba(186, 152, 92, 0)');
      } else {
        g.addColorStop(0, 'rgba(26, 22, 16, 0.11)');
        g.addColorStop(1, 'rgba(26, 22, 16, 0)');
      }
      brCtx.fillStyle = g;
      brCtx.beginPath();
      brCtx.arc(x, y, rad, 0, Math.PI * 2);
      brCtx.fill();
    }

    // Fine directional forged-steel brushing
    for (let i = 0; i < 950; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 16 + rand() * 64;
      brCtx.strokeStyle =
        rand() > 0.45
          ? 'rgba(218, 186, 122, 0.09)'
          : 'rgba(22, 18, 14, 0.12)';
      brCtx.lineWidth = 0.5 + rand() * 0.9;
      brCtx.beginPath();
      brCtx.moveTo(x, y);
      brCtx.lineTo(x + (rand() - 0.5) * 4, y + len);
      brCtx.stroke();
    }
  }

  // 3. Blackened wrought-iron albedo map (dark charcoal iron with faint bronze edge patina)
  const ironCanvas = document.createElement('canvas');
  ironCanvas.width = size;
  ironCanvas.height = size;
  const irCtx = ironCanvas.getContext('2d');
  if (irCtx) {
    const grad = irCtx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#2a2b2f');
    grad.addColorStop(0.5, '#1e2024');
    grad.addColorStop(1, '#2d2924');
    irCtx.fillStyle = grad;
    irCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 800; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 14 + rand() * 52;
      irCtx.strokeStyle =
        rand() > 0.65
          ? 'rgba(130, 102, 58, 0.08)'
          : 'rgba(80, 84, 94, 0.09)';
      irCtx.lineWidth = 0.6 + rand() * 0.8;
      irCtx.beginPath();
      irCtx.moveTo(x, y);
      irCtx.lineTo(x + (rand() - 0.5) * 3, y + len);
      irCtx.stroke();
    }
  }

  const configureTexture = (
    canvas: HTMLCanvasElement,
    isColor: boolean
  ): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = Math.max(1, maxAnisotropy);
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.needsUpdate = true;
    return tex;
  };

  return {
    bronzeMap: configureTexture(bronzeCanvas, true),
    ironMap: configureTexture(ironCanvas, true),
    bumpMap: configureTexture(bumpCanvas, false),
    roughnessMap: configureTexture(roughCanvas, false),
  };
}

/**
 * Builds a sleek, razor-sharp double-beveled diamond spearhead & central blade spine
 * matching the crisp faceted silhouette of the forged reference trident.
 */
function createCenterSpearGeometry(): THREE.BufferGeometry {
  // Tip at y=2.55, flaring subtly to crisp spear barbs at y=1.42, slender diamond stem down to y=-0.45
  const tip = [0, 2.58, 0];
  const leftBarb = [-0.33, 1.44, 0];
  const rightBarb = [0.33, 1.44, 0];
  const leftWaist = [-0.14, 1.56, 0];
  const rightWaist = [0.14, 1.56, 0];

  const ridgeMidFront = [0, 1.58, 0.16];
  const ridgeMidBack = [0, 1.58, -0.16];

  const stemMidFront = [0, 0.4, 0.15];
  const stemMidBack = [0, 0.4, -0.15];
  const stemMidLeft = [-0.13, 0.4, 0];
  const stemMidRight = [0.13, 0.4, 0];

  const baseFront = [0, -0.48, 0.18];
  const baseBack = [0, -0.48, -0.18];
  const baseLeft = [-0.22, -0.48, 0];
  const baseRight = [0.22, -0.48, 0];

  const positions: number[] = [];
  const uvs: number[] = [];

  const pushTri = (a: number[], b: number[], c: number[]) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uvs.push(
      a[0] * 0.5 + 0.5,
      (a[1] + 0.5) * 0.32,
      b[0] * 0.5 + 0.5,
      (b[1] + 0.5) * 0.32,
      c[0] * 0.5 + 0.5,
      (c[1] + 0.5) * 0.32
    );
  };

  // Front spearhead facets
  pushTri(tip, leftBarb, ridgeMidFront);
  pushTri(tip, ridgeMidFront, rightBarb);
  pushTri(ridgeMidFront, leftBarb, leftWaist);
  pushTri(ridgeMidFront, rightWaist, rightBarb);

  // Back spearhead facets
  pushTri(tip, ridgeMidBack, leftBarb);
  pushTri(tip, rightBarb, ridgeMidBack);
  pushTri(ridgeMidBack, leftWaist, leftBarb);
  pushTri(ridgeMidBack, rightBarb, rightWaist);

  // Upper central stem (front & back diamond faces)
  pushTri(ridgeMidFront, leftWaist, stemMidLeft);
  pushTri(ridgeMidFront, stemMidLeft, stemMidFront);
  pushTri(ridgeMidFront, stemMidFront, stemMidRight);
  pushTri(ridgeMidFront, stemMidRight, rightWaist);

  pushTri(ridgeMidBack, stemMidLeft, leftWaist);
  pushTri(ridgeMidBack, stemMidBack, stemMidLeft);
  pushTri(ridgeMidBack, stemMidRight, stemMidBack);
  pushTri(ridgeMidBack, rightWaist, stemMidRight);

  // Lower flared stem meeting the V-crown
  pushTri(stemMidFront, stemMidLeft, baseLeft);
  pushTri(stemMidFront, baseLeft, baseFront);
  pushTri(stemMidFront, baseFront, baseRight);
  pushTri(stemMidFront, baseRight, stemMidRight);

  pushTri(stemMidBack, baseLeft, stemMidLeft);
  pushTri(stemMidBack, baseBack, baseLeft);
  pushTri(stemMidBack, baseRight, baseBack);
  pushTri(stemMidBack, stemMidRight, baseRight);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds one sleek, razor-pointed sweeping gothic outer prong (sign = +1 right, -1 left)
 * with an angular forged lower heel, crisp inner barb notch, and clean beveled ridges.
 */
function createOuterProngGeometry(sign: 1 | -1): THREE.BufferGeometry {
  const shape = new THREE.Shape();

  // Inner junction at the V-crown base
  shape.moveTo(0.14 * sign, -0.58);
  // Crisp angular forged lower cross-arm out to sharp heel corner
  shape.lineTo(0.84 * sign, -0.26);
  shape.lineTo(1.22 * sign, -0.14);
  // Sleek outer sweeping curve rising to a needle-sharp inward-curving tip
  shape.bezierCurveTo(
    1.04 * sign,
    0.42,
    0.98 * sign,
    1.18,
    1.06 * sign,
    2.04
  );
  // Needle-sharp tip descending along the inner cutting edge
  shape.bezierCurveTo(
    0.84 * sign,
    1.68,
    0.7 * sign,
    1.34,
    0.66 * sign,
    1.08
  );
  // Crisp inward barb hook
  shape.lineTo(0.79 * sign, 1.2);
  // Smooth sleek inner gothic arch curving cleanly back to the central stem
  shape.bezierCurveTo(
    0.8 * sign,
    0.64,
    0.74 * sign,
    0.26,
    0.58 * sign,
    0.1
  );
  shape.bezierCurveTo(
    0.42 * sign,
    -0.06,
    0.26 * sign,
    -0.14,
    0.14 * sign,
    -0.08
  );
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.075,
    bevelSize: 0.042,
    bevelSegments: 2,
    curveSegments: 24,
  });
  geo.translate(0, 0, -0.04);
  normalizeBoundingBoxUVs(geo, 1.15);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the dark forged V-shaped crown housing uniting the 3 prongs into the socket.
 */
function createCrownHousingGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.92);
  shape.lineTo(0.24, -0.68);
  shape.lineTo(0.74, -0.26);
  shape.lineTo(0.56, -0.02);
  shape.lineTo(0.18, -0.24);
  shape.lineTo(0.15, 0.32);
  shape.lineTo(0, 0.46);
  shape.lineTo(-0.15, 0.32);
  shape.lineTo(-0.18, -0.24);
  shape.lineTo(-0.56, -0.02);
  shape.lineTo(-0.74, -0.26);
  shape.lineTo(-0.24, -0.68);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.085,
    bevelSize: 0.045,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.07);
  normalizeBoundingBoxUVs(geo, 1.0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Raised forged bronze central spine rib running down the V-crown.
 */
function createCrownSpineRibGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.56);
  shape.lineTo(0.095, -0.04);
  shape.lineTo(0, -0.78);
  shape.lineTo(-0.095, -0.04);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.03,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -0.11);
  normalizeBoundingBoxUVs(geo, 1.0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Compact dark cast-iron socket collar directly beneath the V-crown (matches reference neck ring).
 */
function createSocketCollarGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, 0.28),
    new THREE.Vector2(0.22, 0.28),
    new THREE.Vector2(0.27, 0.18),
    new THREE.Vector2(0.21, 0.1),
    new THREE.Vector2(0.28, 0.02),
    new THREE.Vector2(0.28, -0.06),
    new THREE.Vector2(0.19, -0.13),
    new THREE.Vector2(0.21, -0.22),
    new THREE.Vector2(0.16, -0.28),
    new THREE.Vector2(0.01, -0.28),
  ];
  return new THREE.LatheGeometry(pts, 14);
}

/**
 * Heavy slender blackened-iron forged vertical shaft extending cleanly down behind title & buttons.
 */
function createForgedShaftGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.155, 0),
    new THREE.Vector2(0.165, -0.18),
    new THREE.Vector2(0.148, -0.28),
    new THREE.Vector2(0.145, -1.75),
    new THREE.Vector2(0.168, -1.86),
    new THREE.Vector2(0.145, -1.96),
    new THREE.Vector2(0.142, -3.6),
    new THREE.Vector2(0.165, -3.72),
    new THREE.Vector2(0.14, -3.84),
    new THREE.Vector2(0.136, -5.8),
  ];
  return new THREE.LatheGeometry(pts, 18);
}

/**
 * Assembles the multi-part forged bronze & blackened iron 3D trident group.
 */
export function buildForgedTrident(maxAnisotropy: number): TridentBuildResult {
  const { bronzeMap, ironMap, bumpMap, roughnessMap } =
    createForgedMetalTextures(maxAnisotropy);

  // Material 1: Weathered forged bronze (spearhead & curved gothic outer blades)
  const agedBronze = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: bronzeMap,
    bumpMap,
    bumpScale: 0.032,
    roughnessMap,
    metalness: 0.9,
    roughness: 0.36,
    envMapIntensity: 1.2,
  });

  // Material 2: Subtle dark burnished bronze (crown spine crest, thin forged collar rings)
  const burnishedBronze = new THREE.MeshStandardMaterial({
    color: 0x9b7c46,
    bumpMap,
    bumpScale: 0.025,
    metalness: 0.92,
    roughness: 0.3,
    envMapIntensity: 1.3,
  });

  // Material 3: Blackened wrought iron (V-crown core, socket, long vertical shaft) — rougher contrast
  const forgedIron = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: ironMap,
    bumpMap,
    bumpScale: 0.042,
    roughnessMap,
    metalness: 0.82,
    roughness: 0.62,
    envMapIntensity: 0.9,
  });

  const group = new THREE.Group();
  group.name = 'ForgedWerenoiTrident';

  // Part 1: Central diamond-faceted spearhead & stem
  const centerBladeGeo = createCenterSpearGeometry();
  const centerBladeMesh = new THREE.Mesh(centerBladeGeo, agedBronze);
  centerBladeMesh.name = 'CenterSpearhead';
  group.add(centerBladeMesh);

  // Part 2: Right curved barbed gothic outer prong
  const rightProngGeo = createOuterProngGeometry(1);
  const rightProngMesh = new THREE.Mesh(rightProngGeo, agedBronze);
  rightProngMesh.name = 'RightOuterProng';
  group.add(rightProngMesh);

  // Part 3: Left curved barbed gothic outer prong
  const leftProngGeo = createOuterProngGeometry(-1);
  const leftProngMesh = new THREE.Mesh(leftProngGeo, agedBronze);
  leftProngMesh.name = 'LeftOuterProng';
  group.add(leftProngMesh);

  // Part 4: Blackened forged V-crown housing
  const crownGeo = createCrownHousingGeometry();
  const crownMesh = new THREE.Mesh(crownGeo, forgedIron);
  crownMesh.name = 'CrownHousing';
  group.add(crownMesh);

  // Part 5: Raised weathered bronze central spine rib
  const crestGeo = createCrownSpineRibGeometry();
  const crestMesh = new THREE.Mesh(crestGeo, burnishedBronze);
  crestMesh.name = 'CrownSpineRib';
  group.add(crestMesh);

  // Part 6: Compact cast-iron socket collar directly beneath crown
  const socketGeo = createSocketCollarGeometry();
  const socketMesh = new THREE.Mesh(socketGeo, forgedIron);
  socketMesh.position.y = -1.04;
  socketMesh.name = 'SocketCollar';
  group.add(socketMesh);

  // Part 7 & 8: Tight forged bronze collar accent bands (restrained, dark-metallic)
  const ringGeo = new THREE.TorusGeometry(0.22, 0.028, 10, 24);
  const upperRing = new THREE.Mesh(ringGeo, burnishedBronze);
  upperRing.rotation.x = Math.PI / 2;
  upperRing.position.y = -0.88;
  upperRing.name = 'UpperCollarBand';
  group.add(upperRing);

  const lowerRing = new THREE.Mesh(ringGeo, burnishedBronze);
  lowerRing.rotation.x = Math.PI / 2;
  lowerRing.scale.set(0.82, 0.82, 0.82);
  lowerRing.position.y = -1.24;
  lowerRing.name = 'LowerCollarBand';
  group.add(lowerRing);

  // Part 9: Heavy slender blackened-iron vertical shaft
  const shaftGeo = createForgedShaftGeometry();
  const shaftMesh = new THREE.Mesh(shaftGeo, forgedIron);
  shaftMesh.position.y = -1.26;
  shaftMesh.name = 'ForgedShaft';
  group.add(shaftMesh);

  // Part 10: Subtle forged bronze ferrule band lower on the shaft
  const ferruleGeo = new THREE.CylinderGeometry(0.168, 0.168, 0.1, 16);
  const ferruleMesh = new THREE.Mesh(ferruleGeo, burnishedBronze);
  ferruleMesh.position.y = -3.12;
  ferruleMesh.name = 'ShaftFerruleBand';
  group.add(ferruleMesh);

  const textures = [bronzeMap, ironMap, bumpMap, roughnessMap];
  const geometries = [
    centerBladeGeo,
    rightProngGeo,
    leftProngGeo,
    crownGeo,
    crestGeo,
    socketGeo,
    ringGeo,
    shaftGeo,
    ferruleGeo,
  ];

  const dispose = () => {
    for (const g of geometries) {
      g.dispose();
    }
    agedBronze.dispose();
    burnishedBronze.dispose();
    forgedIron.dispose();
    for (const t of textures) {
      t.dispose();
    }
  };

  return {
    group,
    materials: {
      agedBronze,
      burnishedBronze,
      forgedIron,
      textures,
    },
    dispose,
  };
}
